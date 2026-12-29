package com.todonote.widget;

import static org.junit.Assert.*;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import org.junit.Test;

public class LogicTest {
    private static Map<String, Object> todo(String due, String repeat, long anchor) {
        return new HashMap<>(Map.of("title", "약 먹기", "due", due, "repeat", repeat, "anchorDay", anchor, "done", false, "folder", "집", "created", 1L));
    }

    /** web-results.txt는 웹앱의 logic.js로 만든 정답입니다. */
    @Test public void sameAsWebApp() throws IOException {
        int n = 0;
        try (BufferedReader r = new BufferedReader(new InputStreamReader(getClass().getResourceAsStream("/web-results.txt"), StandardCharsets.UTF_8))) {
            for (String line; (line = r.readLine()) != null; n++) {
                String[] p = line.split("\\|");
                LocalDate today = LocalDate.parse(p[0]);
                assertEquals(line, "a_" + p[4], Logic.nextId("a", todo(p[1], p[2], Long.parseLong(p[3])), today));
                assertEquals(line, p[5], Logic.day(p[1], today));
            }
        }
        assertEquals(324, n);
    }

    @Test public void nextKeepsSeriesAndFields() {
        LocalDate today = LocalDate.parse("2026-12-29");
        Map<String, Object> t = todo("2026-12-29", "daily", 29);
        String first = Logic.nextId("a", t, today);
        Map<String, Object> n = Logic.nextTodo("a", t, first, 5);
        assertEquals("a_2026-12-30", first);
        assertEquals("a", n.get("series"));
        assertEquals("집", n.get("folder"));
        assertEquals(n.get("created"), n.get("updated"));
        assertEquals("a_2026-12-31", Logic.nextId(first, n, today.plusDays(1)));
        assertEquals("", Logic.nextId("b", todo("", "", 0), today));
    }

    @Test public void groups() {
        LocalDate today = LocalDate.parse("2026-12-29");
        assertEquals("지난 일", Logic.group("2026-12-28", today));
        assertEquals("오늘", Logic.group("2026-12-29", today));
        assertEquals("예정", Logic.group("2027-01-01", today));
        assertEquals("날짜 없음", Logic.group("", today));
    }
}
