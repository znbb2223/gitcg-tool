package com.dsh.gitcg;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Build-time open-addressed table. No runtime scan, no per-entry objects. */
final class ImageIndex {
    private final byte[] table;
    private final int mask;

    ImageIndex(InputStream stream) throws IOException {
        try (DataInputStream in = new DataInputStream(stream)) {
            if (in.readInt() != 0x494d3434) throw new IOException("Wrong image index");
            int slots = in.readInt(), size = in.readInt();
            if (slots < 2 || slots > 65536 || Integer.bitCount(slots) != 1 ||
                    size <= slots * 4 || size > 4000000) throw new IOException("Bad table size");
            mask = slots - 1;
            table = new byte[size];
            in.readFully(table);
        }
    }

    private int offset(int i) {
        return (table[i] & 255) << 24 | (table[i+1] & 255) << 16 |
                (table[i+2] & 255) << 8 | (table[i+3] & 255);
    }

    String resolve(String path) {
        if (!path.endsWith(".webp")) return path;
        int hash = path.hashCode();
        int slot = (hash ^ (hash >>> 16)) & mask;
        scan: for (int tries=0; tries<=mask; tries++, slot=(slot+1)&mask) {
            int p = offset(slot * 4);
            if (p == 0) return path;
            int len = table[p++] & 255;
            if (len != path.length()) continue;
            for (int i=0; i<len; i++) if (table[p+i] != path.charAt(i)) continue scan;
            int target = offset(p+len);
            return new String(table, target+1, table[target]&255, StandardCharsets.US_ASCII);
        }
        return path;
    }
}
