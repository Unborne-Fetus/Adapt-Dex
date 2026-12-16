package com.briskemerald.briskdex;

import java.io.*;
import java.util.Arrays;

public final class SaveDocumentWriterTest {
    static final byte[] ORIGINAL = bytes(0x5a);
    static final byte[] PATCH = bytes(0xa5);

    static byte[] bytes(int value) {
        byte[] raw = new byte[131072];
        Arrays.fill(raw, (byte)value);
        return raw;
    }

    static class FakeProvider implements SaveDocumentWriter.Document {
        byte[] current = ORIGINAL.clone();
        int opened;
        boolean failFirst, failAll, loseLast;
        public InputStream read() { return new ByteArrayInputStream(current); }
        public OutputStream truncate() {
            current = new byte[0];
            int attempt = ++opened;
            return new OutputStream() {
                @Override public void write(int b) throws IOException { throw new IOException("unused"); }
                @Override public void write(byte[] all) throws IOException {
                    if (failAll || (failFirst && attempt == 1)) {
                        current = Arrays.copyOf(all, 13);
                        throw new IOException("simulated provider failure after truncation");
                    }
                    current = loseLast && attempt == 1 ? Arrays.copyOf(all, all.length - 1) : all.clone();
                }
            };
        }
    }

    static class Journal implements SaveDocumentWriter.Backup {
        byte[] pending, backup;
        public void store(byte[] b) throws IOException {
            if (pending != null) throw new IOException("previous copy is pending");
            pending = b.clone();
        }
        public void finish() { backup = pending; pending = null; }
    }

    static void check(boolean b, String label) {
        if (!b) throw new AssertionError(label);
    }

    interface Attempt { void run() throws IOException; }

    static void fails(Attempt op, String expected) throws IOException {
        try { op.run(); } catch (IOException error) {
            check(error.getMessage().contains(expected), error.getMessage());
            return;
        }
        throw new AssertionError("expected: " + expected);
    }

    public static void main(String[] args) throws Exception {
        FakeProvider before = new FakeProvider();
        before.failFirst = true;
        // Previous bridge copied a backup, opened "wt", then wrote and flushed
        // with no rollback on failure. Simulate its write sequence verbatim.
        byte[] oldBackup = before.read().readAllBytes();
        fails(() -> { try (OutputStream out = before.truncate()) { out.write(PATCH); out.flush(); } }, "after truncation");
        check(before.current.length == 13 && Arrays.equals(oldBackup, ORIGINAL), "reproduced original external corruption");

        FakeProvider restored = new FakeProvider();
        restored.failFirst = true;
        Journal restoreJournal = new Journal();
        fails(() -> SaveDocumentWriter.replace(restored, PATCH, restoreJournal), "original file was verified intact");
        check(Arrays.equals(restored.current, ORIGINAL) && Arrays.equals(restoreJournal.backup, ORIGINAL), "verified rollback");

        FakeProvider dishonest = new FakeProvider();
        dishonest.loseLast = true;
        fails(() -> SaveDocumentWriter.replace(dishonest, PATCH, new Journal()), "original file was verified intact");
        check(Arrays.equals(dishonest.current, ORIGINAL), "silent short write restored");

        FakeProvider broken = new FakeProvider();
        broken.failAll = true;
        Journal journal = new Journal();
        fails(() -> SaveDocumentWriter.replace(broken, PATCH, journal), "did not confirm recovery");
        check(Arrays.equals(journal.pending, ORIGINAL), "original pending recovery retained after failed restoration");

        FakeProvider fresh = new FakeProvider();
        fails(() -> SaveDocumentWriter.replace(fresh, PATCH, journal), "previous copy is pending");
        check(fresh.opened == 0, "a subsequent write did not discard unresolved recovery");
        fails(() -> SaveDocumentWriter.replace(fresh, PATCH, b -> { throw new IOException("disk full"); }), "disk full");
        check(fresh.opened == 0 && Arrays.equals(fresh.current, ORIGINAL), "backup failure never truncates");
        Journal success = new Journal();
        SaveDocumentWriter.replace(fresh, PATCH, success);
        check(Arrays.equals(fresh.current, PATCH) && Arrays.equals(success.backup, ORIGINAL), "verified write and retained backup");
        SaveDocumentWriter.replace(fresh, PATCH, success);
        check(fresh.opened == 1, "unchanged snapshot did not truncate");
        System.out.println("Reproduced baseline partial overwrite; verified original recovery, pending guard and readback.");
    }
}
