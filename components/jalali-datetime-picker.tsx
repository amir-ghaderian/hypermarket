"use client";

import { useEffect, useMemo, useState } from "react";
import { isValidJalaaliDate, jalaaliMonthLength, toGregorian, toJalaali } from "jalaali-js";

/**
 * تقویم شمسی فارسی برای انتخاب «تاریخ و ساعت» (بدون تقویم میلادی مرورگر).
 *
 * مقدار ورودی/خروجی یک رشتهٔ شمسی به قالب `YYYY/MM/DD HH:mm` با ارقام لاتین است
 * (نمایش آن همیشه با ارقام فارسی انجام می‌شود) و تبدیل به میلادی/ISO در همین
 * ماژول و با منطقهٔ زمانی تهران (`+03:30`) انجام می‌گیرد.
 */
export type JalaliDateTimeParts = { jy: number; jm: number; jd: number; hh: number; mm: number };

const MONTH_NAMES = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
// هفته در ایران از شنبه شروع می‌شود.
const WEEK_DAY_LABELS = ["ش", "ی", "د", "س", "چ", "پ", "ج"];
const pad = (value: number) => String(value).padStart(2, "0");
const faDigits = (value: string | number) => String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);

export function parseJalaliDateTime(value: string): JalaliDateTimeParts | null {
  const match = value.trim().match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if (!match) return null;
  const jy = Number(match[1]);
  const jm = Number(match[2]);
  const jd = Number(match[3]);
  const hh = match[4] === undefined ? 0 : Number(match[4]);
  const mm = match[5] === undefined ? 0 : Number(match[5]);
  if (!isValidJalaaliDate(jy, jm, jd) || hh > 23 || mm > 59) return null;
  return { jy, jm, jd, hh, mm };
}

export function formatJalaliDateTime(value: JalaliDateTimeParts | string): string {
  const parts = typeof value === "string" ? parseJalaliDateTime(value) : value;
  if (!parts) return typeof value === "string" ? value : "";
  return `${parts.jy}/${pad(parts.jm)}/${pad(parts.jd)} ${pad(parts.hh)}:${pad(parts.mm)}`;
}

/** تاریخ و ساعت فعلی تهران به‌صورت شمسی. */
export function tehranNowJalali(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const jalali = toJalaali(Number(values.year), Number(values.month), Number(values.day));
  return formatJalaliDateTime({ jy: jalali.jy, jm: jalali.jm, jd: jalali.jd, hh: Number(values.hour), mm: Number(values.minute) });
}

/** تبدیل رشتهٔ شمسی (تاریخ + ساعت) به Date میلادی با آفست ثابت تهران؛ نامعتبر → null. */
export function jalaaliToTehranDate(value: string): Date | null {
  const parts = parseJalaliDateTime(value);
  if (!parts) return null;
  const gregorian = toGregorian(parts.jy, parts.jm, parts.jd);
  const parsed = new Date(`${gregorian.gy}-${pad(gregorian.gm)}-${pad(gregorian.gd)}T${pad(parts.hh)}:${pad(parts.mm)}:00+03:30`);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export default function JalaliDateTimePicker({ value, onChange, label = "تاریخ و ساعت فاکتور", hint }: { value: string; onChange: (value: string) => void; label?: string; hint?: string }) {
  const selected = useMemo(() => parseJalaliDateTime(value), [value]);
  const now = useMemo(() => parseJalaliDateTime(tehranNowJalali()) ?? { jy: 1400, jm: 1, jd: 1, hh: 0, mm: 0 }, []);
  const [open, setOpen] = useState(false);
  const [hour, setHour] = useState(selected?.hh ?? now.hh);
  const [minute, setMinute] = useState(selected?.mm ?? now.mm);
  const [view, setView] = useState({ jy: selected?.jy ?? now.jy, jm: selected?.jm ?? now.jm });

  useEffect(() => {
    const parts = parseJalaliDateTime(value);
    if (!parts) return;
    setHour(parts.hh);
    setMinute(parts.mm);
    setView({ jy: parts.jy, jm: parts.jm });
  }, [value]);

  const firstOfMonth = toGregorian(view.jy, view.jm, 1);
  // شنبه = ستون اول
  const offset = (new Date(Date.UTC(firstOfMonth.gy, firstOfMonth.gm - 1, firstOfMonth.gd)).getUTCDay() + 1) % 7;
  const daysInMonth = jalaaliMonthLength(view.jy, view.jm);
  const cells = Array.from({ length: offset + daysInMonth }, (_, index) => (index < offset ? null : index - offset + 1));

  function shiftMonth(delta: number) {
    let jy = view.jy;
    let jm = view.jm + delta;
    if (jm < 1) { jm = 12; jy -= 1; }
    if (jm > 12) { jm = 1; jy += 1; }
    setView({ jy, jm });
  }
  function emit(parts: JalaliDateTimeParts) { onChange(formatJalaliDateTime(parts)); }
  function pickDay(day: number) { emit({ jy: view.jy, jm: view.jm, jd: day, hh: hour, mm: minute }); setOpen(false); }
  function changeTime(nextHour: number, nextMinute: number) {
    setHour(nextHour); setMinute(nextMinute);
    if (!selected) return;
    emit({ jy: selected.jy, jm: selected.jm, jd: selected.jd, hh: nextHour, mm: nextMinute });
  }
  function pickNow() { emit({ jy: now.jy, jm: now.jm, jd: now.jd, hh: hour, mm: minute }); setView({ jy: now.jy, jm: now.jm }); }

  const isSelectedDay = (day: number) => selected !== null && selected.jy === view.jy && selected.jm === view.jm && selected.jd === day;
  const dayValue = (day: number) => `${view.jy}/${pad(view.jm)}/${pad(day)}`;
  const cellStyle = { minWidth: 0, padding: "6px 0" } as const;

  return (
    <div className="form-label">
      <span>{label}</span>
      <button type="button" className="secondary-button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span dir="rtl">{selected ? formatJalaliDateTime(selected).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]) : "انتخاب تاریخ و ساعت شمسی"}</span>
        <span aria-hidden="true">🗓</span>
      </button>
      {hint && <small>{hint}</small>}
      {open && (
        <div role="dialog" aria-label={label} dir="rtl" style={{ marginTop: 8, width: "min(100%, 360px)", padding: 12, background: "#fff", border: "1px solid #dfe4dc", borderRadius: 12, boxShadow: "0 8px 24px #0001" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <button type="button" className="secondary-button" aria-label="ماه بعد" onClick={() => shiftMonth(1)}>‹</button>
            <strong>{MONTH_NAMES[view.jm - 1]} {faDigits(view.jy)}</strong>
            <button type="button" className="secondary-button" aria-label="ماه قبل" onClick={() => shiftMonth(-1)}>›</button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3, marginTop: 10, textAlign: "center" }}>
            {WEEK_DAY_LABELS.map((day) => <b key={day} style={{ fontSize: 12, color: "#6b7269" }}>{day}</b>)}
            {cells.map((day, index) => day === null
              ? <span key={`empty-${index}`} />
              : <button key={day} type="button" className={isSelectedDay(day) ? "primary-button" : "secondary-button"} style={cellStyle} aria-pressed={isSelectedDay(day)} aria-label={`${dayValue(day)}`} onClick={() => pickDay(day)}>{faDigits(day)}</button>)}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 10 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              ساعت
              <select value={hour} onChange={(event) => changeTime(Number(event.target.value), minute)}>
                {Array.from({ length: 24 }, (_, value) => <option key={value} value={value}>{faDigits(pad(value))}</option>)}
              </select>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              دقیقه
              <select value={minute} onChange={(event) => changeTime(hour, Number(event.target.value))}>
                {Array.from({ length: 60 }, (_, value) => <option key={value} value={value}>{faDigits(pad(value))}</option>)}
              </select>
            </label>
            <button type="button" className="secondary-button" onClick={pickNow}>امروز</button>
            <button type="button" className="text-button" onClick={() => setOpen(false)}>بستن</button>
          </div>
        </div>
      )}
    </div>
  );
}
