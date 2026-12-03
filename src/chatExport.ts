/**
 * Parser for WhatsApp "Export chat" text files (Android + iOS).
 *
 * Android: `31/12/2024, 14:35 - Alice: hello`
 *          `12/31/24, 2:35 PM - Bob: hi`
 * iOS:     `[31/12/2024, 14:35:20] Alice: hello`
 * Multi-line messages continue on following lines. Lines without `Name: ` are system notices.
 */

export type DateOrder = "auto" | "dmy" | "mdy";

export type ParsedMessage = {
  at: Date;
  /** null for system notices (joins, subject changes, encryption banner, ...) */
  sender: string | null;
  /** Message text, or the caption when an attachment is present. */
  text: string;
  /** File name referenced by the export, e.g. IMG-20240101-WA0001.jpg */
  attachment: string | null;
  /** Export said "<Media omitted>" – there is no file name to look up. */
  mediaOmitted: boolean;
};

const DATE = String.raw`(\d{1,4}[/.\-]\d{1,2}[/.\-]\d{1,4})`;
const TIME = String.raw`(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?)`;
const AMPM = String.raw`([ap]\.?\s?m\.?)?`;

const IOS_HEADER = new RegExp(String.raw`^\[${DATE},?\s+${TIME}\s*${AMPM}\]\s?(.*)$`, "i");
const ANDROID_HEADER = new RegExp(String.raw`^${DATE},?\s+${TIME}\s*${AMPM}\s+-\s(.*)$`, "i");

const SENDER_SPLIT = /^([^:]{1,100}?):\s([\s\S]*)$/;
const ATTACHED_IOS = /^<attached:\s*(.+?)>$/i;
const ATTACHED_ANDROID = /^(.+?)\s\(file attached\)$/i;
const MEDIA_OMITTED =
  /^<?(media|image|video|audio|sticker|gif|document|contact card|voice message)s?\s+omitted>?$/i;

/** Invisible direction marks and narrow no-break spaces that WhatsApp sprinkles into exports. */
function clean(line: string): string {
  return line
    .replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/\r$/, "");
}

type RawEntry = {
  d: [number, number, number];
  hh: number;
  mm: number;
  ss: number;
  ampm: string | undefined;
  yearFirst: boolean;
  first: string;
  rest: string[];
};

function matchHeader(line: string): RegExpExecArray | null {
  return IOS_HEADER.exec(line) ?? ANDROID_HEADER.exec(line);
}

export function parseChatExport(
  rawText: string,
  order: DateOrder = "auto",
): { messages: ParsedMessage[]; dateOrder: "dmy" | "mdy" } {
  const text = rawText.replace(/^\uFEFF/, "");
  const entries: RawEntry[] = [];

  for (const rawLine of text.split("\n")) {
    const line = clean(rawLine);
    const m = matchHeader(line);
    if (m) {
      const parts = m[1].split(/[/.\-]/).map(Number) as [number, number, number];
      const t = m[2].split(/[:.]/).map(Number);
      entries.push({
        d: parts,
        hh: t[0],
        mm: t[1],
        ss: t[2] ?? 0,
        ampm: m[3]?.[0]?.toLowerCase(),
        yearFirst: m[1].split(/[/.\-]/)[0].length === 4,
        first: m[4] ?? "",
        rest: [],
      });
    } else if (entries.length) {
      entries[entries.length - 1].rest.push(line);
    }
  }

  // Day/month order: decide from the data when it is unambiguous.
  let dateOrder: "dmy" | "mdy" = order === "mdy" ? "mdy" : "dmy";
  if (order === "auto") {
    for (const e of entries) {
      if (e.yearFirst) continue;
      if (e.d[0] > 12) {
        dateOrder = "dmy";
        break;
      }
      if (e.d[1] > 12) {
        dateOrder = "mdy";
        break;
      }
    }
  }

  const messages: ParsedMessage[] = [];
  for (const e of entries) {
    let year: number, month: number, day: number;
    if (e.yearFirst) [year, month, day] = e.d;
    else if (dateOrder === "dmy") [day, month, year] = e.d;
    else [month, day, year] = e.d;
    if (year < 100) year += 2000;

    let hh = e.hh;
    if (e.ampm === "p" && hh < 12) hh += 12;
    if (e.ampm === "a" && hh === 12) hh = 0;

    const at = new Date(year, month - 1, day, hh, e.mm, e.ss);
    if (Number.isNaN(at.getTime())) continue;

    const split = SENDER_SPLIT.exec(e.first);
    if (!split) {
      messages.push({
        at,
        sender: null,
        text: [e.first, ...e.rest].join("\n").trim(),
        attachment: null,
        mediaOmitted: false,
      });
      continue;
    }

    const sender = split[1].trim();
    const firstLine = split[2].trim();
    const tail = e.rest.join("\n");

    let attachment: string | null = null;
    let mediaOmitted = false;
    let caption = [firstLine, tail].filter((s, i) => i === 0 || s.length).join("\n");

    const ios = ATTACHED_IOS.exec(firstLine);
    const android = ATTACHED_ANDROID.exec(firstLine);
    if (ios || android) {
      attachment = (ios ?? android)![1].trim();
      caption = tail;
    } else if (MEDIA_OMITTED.test(firstLine)) {
      mediaOmitted = true;
      caption = tail;
    }

    messages.push({
      at,
      sender,
      text: caption.trim(),
      attachment,
      mediaOmitted,
    });
  }

  return { messages, dateOrder };
}
