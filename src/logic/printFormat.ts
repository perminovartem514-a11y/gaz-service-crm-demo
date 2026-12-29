import type { CrmSettings } from '../types';

const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

/** Always Russian dd.mm.yyyy, independent of the interface date format. */
export function formatPrintDate(value?: string): string {
  if (!value) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (m) return m[3] + '.' + m[2] + '.' + m[1];
  const ru = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(value.trim());
  if (ru) return ru[1] + '.' + ru[2] + '.' + ru[3];
  return value;
}

export function formatPrintDateTime(value?: string): string {
  const date = formatPrintDate(value);
  const t = /[T ](\d{2}:\d{2})/.exec(value || '');
  return t ? date + ' ' + t[1] : date;
}

export function formatPrintDateLong(value?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((value || '').trim());
  if (!m) return formatPrintDate(value);
  return Number(m[3]) + ' ' + MONTHS_GEN[Number(m[2]) - 1] + ' ' + m[1] + ' г.';
}

export function formatPrintMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(safe) + ' ₽';
}

export function formatPrintQty(qty: number): string {
  const safe = Number.isFinite(qty) ? qty : 0;
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 }).format(safe);
}

function plural(n: number, one: string, few: string, many: string): string {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

const ONES_M = ['', 'один', 'два', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const ONES_F = ['', 'одна', 'две', 'три', 'четыре', 'пять', 'шесть', 'семь', 'восемь', 'девять'];
const TEENS = ['десять', 'одиннадцать', 'двенадцать', 'тринадцать', 'четырнадцать', 'пятнадцать', 'шестнадцать', 'семнадцать', 'восемнадцать', 'девятнадцать'];
const TENS = ['', '', 'двадцать', 'тридцать', 'сорок', 'пятьдесят', 'шестьдесят', 'семьдесят', 'восемьдесят', 'девяносто'];
const HUNDREDS = ['', 'сто', 'двести', 'триста', 'четыреста', 'пятьсот', 'шестьсот', 'семьсот', 'восемьсот', 'девятьсот'];

function tripleToWords(n: number, feminine: boolean): string[] {
  const out: string[] = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h) out.push(HUNDREDS[h]!);
  if (rest >= 10 && rest < 20) {
    out.push(TEENS[rest - 10]!);
  } else {
    const t = Math.floor(rest / 10);
    const o = rest % 10;
    if (t) out.push(TENS[t]!);
    if (o) out.push((feminine ? ONES_F : ONES_M)[o]!);
  }
  return out;
}

/** «Двадцать три тысячи двести тридцать рублей 50 копеек» */
export function moneyToWords(amount: number): string {
  const safe = Math.max(0, Number.isFinite(amount) ? amount : 0);
  const totalKop = Math.round(safe * 100);
  let rub = Math.floor(totalKop / 100);
  const kop = totalKop % 100;
  const parts: string[] = [];
  if (rub === 0) parts.push('ноль');
  const groups: { value: number; feminine: boolean; forms?: [string, string, string] }[] = [
    { value: Math.floor(rub / 1_000_000_000) % 1000, feminine: false, forms: ['миллиард', 'миллиарда', 'миллиардов'] },
    { value: Math.floor(rub / 1_000_000) % 1000, feminine: false, forms: ['миллион', 'миллиона', 'миллионов'] },
    { value: Math.floor(rub / 1000) % 1000, feminine: true, forms: ['тысяча', 'тысячи', 'тысяч'] },
    { value: rub % 1000, feminine: false },
  ];
  for (const g of groups) {
    if (!g.value) continue;
    parts.push(...tripleToWords(g.value, g.feminine));
    if (g.forms) parts.push(plural(g.value, ...g.forms));
  }
  rub = Math.floor(totalKop / 100);
  parts.push(plural(rub, 'рубль', 'рубля', 'рублей'));
  parts.push(String(kop).padStart(2, '0'));
  parts.push(plural(kop, 'копейка', 'копейки', 'копеек'));
  const text = parts.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export interface CompanyRequisites {
  name: string;
  logo?: string;
  headerNote?: string;
  lines: string[];
  bank: string[];
  director?: string;
}

export function companyRequisites(settings: CrmSettings): CompanyRequisites {
  const pr = settings.printSettings;
  const showLogo = pr?.showLogo !== false;
  const showReq = pr?.showRequisites !== false;
  const lines: string[] = [];
  if (showReq) {
    const innRaw = (settings.companyInn || '').trim();
    const innHasKpp = /кпп/i.test(innRaw);
    const inn = innRaw ? (innRaw.toUpperCase().startsWith('ИНН') ? innRaw : 'ИНН ' + innRaw) : '';
    const kpp = !innHasKpp && settings.companyKpp ? 'КПП ' + settings.companyKpp : '';
    const tax = [inn, kpp].filter(Boolean).join(', ');
    if (tax) lines.push(tax);
    if (settings.companyOgrn) lines.push('ОГРН ' + settings.companyOgrn);
  }
  if (settings.companyAddress) lines.push(settings.companyAddress);
  if (settings.companyPhone) lines.push('Тел.: ' + settings.companyPhone);
  const bank: string[] = [];
  if (showReq && settings.companyBank) {
    bank.push('Банк: ' + settings.companyBank);
    if (settings.companyBik) bank.push('БИК ' + settings.companyBik);
    if (settings.companyAccount) bank.push('р/с ' + settings.companyAccount);
  }
  return {
    name: settings.companyName,
    logo: showLogo && settings.companyLogo ? settings.companyLogo : undefined,
    headerNote: pr?.headerNote || undefined,
    lines,
    bank,
    director: settings.companyDirector,
  };
}
