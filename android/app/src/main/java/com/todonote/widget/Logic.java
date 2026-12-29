package com.todonote.widget;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.Map;

/** 날짜와 반복 계산. 웹앱의 logic.js, setDone과 같은 결과가 나와야 합니다. */
final class Logic {
    private Logic() {}

    static String text(Object o) { return o instanceof String s ? s : ""; }

    static LocalDate nextDue(LocalDate due, String repeat, LocalDate today, int anchorDay) {
        LocalDate n = step(due, repeat, anchorDay);
        while (!n.isAfter(today)) n = step(n, repeat, anchorDay);
        return n;
    }

    private static LocalDate step(LocalDate d, String repeat, int anchorDay) {
        if (repeat.equals("monthly")) {
            YearMonth m = YearMonth.from(d).plusMonths(1);
            return m.atDay(Math.min(anchorDay, m.lengthOfMonth()));
        }
        if (repeat.equals("weekly")) return d.plusDays(7);
        LocalDate n = d.plusDays(1);
        if (repeat.equals("weekdays")) while (n.getDayOfWeek() == DayOfWeek.SATURDAY || n.getDayOfWeek() == DayOfWeek.SUNDAY) n = n.plusDays(1);
        return n;
    }

    static String repeatName(String repeat) {
        return switch (repeat) { case "daily" -> "매일"; case "weekdays" -> "평일마다"; case "weekly" -> "매주"; case "monthly" -> "매월"; default -> ""; };
    }

    static String day(String due, LocalDate today) {
        LocalDate d = LocalDate.parse(due);
        if (d.equals(today)) return "오늘";
        if (d.equals(today.plusDays(1))) return "내일";
        if (d.equals(today.minusDays(1))) return "어제";
        String year = d.getYear() == today.getYear() ? "" : d.getYear() + "년 ";
        return year + d.getMonthValue() + "월 " + d.getDayOfMonth() + "일 (" + "월화수목금토일".charAt(d.getDayOfWeek().getValue() - 1) + ")";
    }

    static String group(String due, LocalDate today) {
        if (due.isEmpty()) return "날짜 없음";
        int c = due.compareTo(today.toString());
        return c < 0 ? "지난 일" : c == 0 ? "오늘" : "예정";
    }

    /** 반복 할 일을 끝냈을 때 새로 만들 다음 할 일의 id. 반복이 아니면 빈 문자열. */
    static String nextId(String id, Map<String, Object> t, LocalDate today) {
        String due = text(t.get("due")), repeat = text(t.get("repeat")), series = text(t.get("series"));
        if (due.isEmpty() || repeat.isEmpty()) return "";
        LocalDate d = LocalDate.parse(due);
        int anchor = t.get("anchorDay") instanceof Number n && n.intValue() > 0 ? n.intValue() : d.getDayOfMonth();
        return (series.isEmpty() ? id : series) + "_" + nextDue(d, repeat, today, anchor);
    }

    static Map<String, Object> nextTodo(String id, Map<String, Object> t, String nextId, long now) {
        Map<String, Object> n = new HashMap<>(t);
        String series = text(t.get("series"));
        n.put("due", nextId.substring(nextId.length() - 10));
        n.put("series", series.isEmpty() ? id : series);
        n.put("done", false);
        n.put("doneAt", null);
        n.put("nextId", "");
        n.put("created", now);
        n.put("updated", now);
        return n;
    }
}
