package com.briskemerald.briskdex;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;

/** Verifies SAF writes; no SAF provider-independent atomic replacement exists. */
final class SaveDocumentWriter {
    static final int MIN_SAVE = 114688;
    static final int MAX_SAVE = 16 * 1024 * 1024;

    interface Document {
        InputStream read() throws IOException;
        OutputStream truncate() throws IOException;
    }

    interface Backup {
        void store(byte[] original) throws IOException;
        default void finish() throws IOException {}
    }

    private static byte[] read(Document doc) throws IOException {
        try (InputStream in = doc.read()) {
            if (in == null) throw new IOException("Could not read the save document");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] block = new byte[16384];
            int size;
            while ((size = in.read(block)) != -1) {
                if (out.size() > MAX_SAVE - size) throw new IOException("Save document exceeds the size limit");
                out.write(block, 0, size);
            }
            return out.toByteArray();
        }
    }

    private static void writeAndVerify(Document doc, byte[] bytes) throws IOException {
        try (OutputStream out = doc.truncate()) {
            if (out == null) throw new IOException("This file provider does not allow writing");
            out.write(bytes);
            out.flush();
        }
        if (!Arrays.equals(bytes, read(doc))) throw new IOException("The file provider did not retain the written bytes");
    }

    static synchronized void replace(Document doc, byte[] replacement, Backup backup) throws IOException {
        if (replacement.length < MIN_SAVE || replacement.length > MAX_SAVE)
            throw new IOException("Replacement file is incomplete or exceeds the size limit");
        byte[] original = read(doc);
        if (original.length < MIN_SAVE)
            throw new IOException("Original file is incomplete; nothing was changed");
        if (Arrays.equals(original, replacement)) return;
        backup.store(original); // Fail before touching the document if backup cannot be saved.
        try {
            writeAndVerify(doc, replacement);
        } catch (Exception writeError) {
            try {
                boolean unchanged = false;
                try {
                    unchanged = Arrays.equals(original, read(doc));
                } catch (Exception inspectionError) {
                    writeError.addSuppressed(inspectionError);
                }
                if (!unchanged) writeAndVerify(doc, original);
            } catch (Exception restoreError) {
                writeError.addSuppressed(restoreError);
                throw new IOException("The provider did not confirm recovery; the original bytes were kept in Adapt Dex’s backup", writeError);
            }
            try { backup.finish(); } catch (Exception finishError) { writeError.addSuppressed(finishError); }
            throw new IOException("The write failed; the original file was verified intact", writeError);
        }
        backup.finish();
    }
}
