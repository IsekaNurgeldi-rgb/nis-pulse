import type { LocalizedText } from "./schema/_helpers";

type SubjectSeed = { code: string; name: LocalizedText; aliases: string[] };

const s = (code: string, ru: string, kk: string, en: string, aliases: string[] = []): SubjectSeed => ({
  code,
  name: { ru, kk, en },
  aliases: [ru, kk, en, ...aliases].map((a) => a.toLowerCase()),
});

/** Subjects taught across NIS grades 7–12. Admins can add more. */
export const SUBJECT_SEED: SubjectSeed[] = [
  s("kazakh_language", "Казахский язык", "Қазақ тілі", "Kazakh language", ["каз. яз", "казахский", "kazakh"]),
  s("kazakh_literature", "Казахская литература", "Қазақ әдебиеті", "Kazakh literature", ["каз. лит"]),
  s("russian_language", "Русский язык", "Орыс тілі", "Russian language", ["рус. яз", "русский", "russian"]),
  s("russian_literature", "Русская литература", "Орыс әдебиеті", "Russian literature", ["рус. лит", "литература"]),
  s("english", "Английский язык", "Ағылшын тілі", "English", ["английский", "англ. яз", "english language"]),
  s("mathematics", "Математика", "Математика", "Mathematics", ["math", "maths"]),
  s("algebra", "Алгебра", "Алгебра", "Algebra"),
  s("geometry", "Геометрия", "Геометрия", "Geometry"),
  s("physics", "Физика", "Физика", "Physics"),
  s("chemistry", "Химия", "Химия", "Chemistry"),
  s("biology", "Биология", "Биология", "Biology"),
  s("geography", "География", "География", "Geography"),
  s("kazakhstan_history", "История Казахстана", "Қазақстан тарихы", "History of Kazakhstan", ["ист. каз"]),
  s("world_history", "Всемирная история", "Дүниежүзі тарихы", "World history", ["всем. ист", "история"]),
  s("informatics", "Информатика", "Информатика", "Computer science", ["ict", "икт", "computer science"]),
  s("law", "Основы права", "Құқық негіздері", "Fundamentals of law", ["право"]),
  s("self_knowledge", "Самопознание", "Өзін-өзі тану", "Self-knowledge"),
  s("global_perspectives", "Глобальные перспективы", "Жаһандық перспективалар", "Global Perspectives", ["gp", "global perspectives and project work"]),
  s("graphics_design", "Графика и проектирование", "Графика және жобалау", "Graphics and design"),
  s("art", "Художественный труд", "Көркем еңбек", "Art and technology", ["худ. труд"]),
  s("music", "Музыка", "Музыка", "Music"),
  s("physical_education", "Физическая культура", "Дене шынықтыру", "Physical education", ["физкультура", "pe", "физ-ра"]),
  s("basic_military", "Начальная военная и технологическая подготовка", "Алғашқы әскери және технологиялық дайындық", "Basic military training", ["нвтп", "аәтд"]),
];
