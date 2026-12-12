import type { LocalizedText } from "./schema/_helpers";

/**
 * Starting reference data. NIS has renamed several schools after city districts;
 * names here use the widely recognised "city + profile" form and are editable
 * by a platform admin. Verify against nis.edu.kz before the pilot.
 */
export const CITY_SEED: { slug: string; name: LocalizedText }[] = [
  { slug: "astana", name: { ru: "Астана", kk: "Астана", en: "Astana" } },
  { slug: "almaty", name: { ru: "Алматы", kk: "Алматы", en: "Almaty" } },
  { slug: "shymkent", name: { ru: "Шымкент", kk: "Шымкент", en: "Shymkent" } },
  { slug: "aktau", name: { ru: "Актау", kk: "Ақтау", en: "Aktau" } },
  { slug: "aktobe", name: { ru: "Актобе", kk: "Ақтөбе", en: "Aktobe" } },
  { slug: "atyrau", name: { ru: "Атырау", kk: "Атырау", en: "Atyrau" } },
  { slug: "karaganda", name: { ru: "Караганда", kk: "Қарағанды", en: "Karaganda" } },
  { slug: "kokshetau", name: { ru: "Кокшетау", kk: "Көкшетау", en: "Kokshetau" } },
  { slug: "kostanay", name: { ru: "Костанай", kk: "Қостанай", en: "Kostanay" } },
  { slug: "kyzylorda", name: { ru: "Кызылорда", kk: "Қызылорда", en: "Kyzylorda" } },
  { slug: "pavlodar", name: { ru: "Павлодар", kk: "Павлодар", en: "Pavlodar" } },
  { slug: "petropavl", name: { ru: "Петропавловск", kk: "Петропавл", en: "Petropavl" } },
  { slug: "semey", name: { ru: "Семей", kk: "Семей", en: "Semey" } },
  { slug: "taldykorgan", name: { ru: "Талдыкорган", kk: "Талдықорған", en: "Taldykorgan" } },
  { slug: "taraz", name: { ru: "Тараз", kk: "Тараз", en: "Taraz" } },
  { slug: "turkistan", name: { ru: "Туркестан", kk: "Түркістан", en: "Turkistan" } },
  { slug: "oral", name: { ru: "Уральск", kk: "Орал", en: "Oral" } },
  { slug: "oskemen", name: { ru: "Усть-Каменогорск", kk: "Өскемен", en: "Oskemen" } },
];

type SchoolSeed = {
  slug: string;
  city: string;
  profile: "phm" | "chb" | "ib" | "other";
  name: LocalizedText;
};

const phm = (city: string, ru: string, kk: string, en: string): SchoolSeed => ({
  slug: `${city}-phm`,
  city,
  profile: "phm",
  name: { ru: `НИШ ФМН, ${ru}`, kk: `${kk} ФМБ НЗМ`, en: `NIS PhM ${en}` },
});
const chb = (city: string, ru: string, kk: string, en: string): SchoolSeed => ({
  slug: `${city}-chb`,
  city,
  profile: "chb",
  name: { ru: `НИШ ХБН, ${ru}`, kk: `${kk} ХББ НЗМ`, en: `NIS ChB ${en}` },
});

export const SCHOOL_SEED: SchoolSeed[] = [
  phm("astana", "Астана", "Астана", "Astana"),
  {
    slug: "astana-nis",
    city: "astana",
    profile: "other",
    name: { ru: "НИШ, Астана", kk: "Астана НЗМ", en: "NIS Astana" },
  },
  {
    slug: "astana-isa",
    city: "astana",
    profile: "ib",
    name: { ru: "Международная школа НИШ, Астана", kk: "Астана НЗМ халықаралық мектебі", en: "NIS International School Astana" },
  },
  phm("almaty", "Алматы", "Алматы", "Almaty"),
  chb("almaty", "Алматы", "Алматы", "Almaty"),
  phm("shymkent", "Шымкент", "Шымкент", "Shymkent"),
  chb("shymkent", "Шымкент", "Шымкент", "Shymkent"),
  chb("aktau", "Актау", "Ақтау", "Aktau"),
  phm("aktobe", "Актобе", "Ақтөбе", "Aktobe"),
  chb("atyrau", "Атырау", "Атырау", "Atyrau"),
  chb("karaganda", "Караганда", "Қарағанды", "Karaganda"),
  phm("kokshetau", "Кокшетау", "Көкшетау", "Kokshetau"),
  phm("kostanay", "Костанай", "Қостанай", "Kostanay"),
  chb("kyzylorda", "Кызылорда", "Қызылорда", "Kyzylorda"),
  chb("pavlodar", "Павлодар", "Павлодар", "Pavlodar"),
  chb("petropavl", "Петропавловск", "Петропавл", "Petropavl"),
  phm("semey", "Семей", "Семей", "Semey"),
  phm("taldykorgan", "Талдыкорган", "Талдықорған", "Taldykorgan"),
  phm("taraz", "Тараз", "Тараз", "Taraz"),
  chb("turkistan", "Туркестан", "Түркістан", "Turkistan"),
  phm("oral", "Уральск", "Орал", "Oral"),
  chb("oskemen", "Усть-Каменогорск", "Өскемен", "Oskemen"),
];
