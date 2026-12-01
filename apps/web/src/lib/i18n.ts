import type { ConversationMode, LanguageCode } from "./types";

export const TRANSLATIONS: Record<
  LanguageCode,
  {
    langName: string;
    tagline: string;
    chooseLanguage: string;
    languageSubtitle: string;
    continueBtn: string;
    authTitle: string;
    authSubtitle: string;
    loginTab: string;
    registerTab: string;
    emailLabel: string;
    passwordLabel: string;
    displayNameLabel: string;
    loginBtn: string;
    registerBtn: string;
    demoBypassBtn: string;
    namingTitle: string;
    namingSubtitle: string;
    malePlaceholder: string;
    femalePlaceholder: string;
    saveNamesBtn: string;
    nameErrorDistinct: string;
    nameErrorEmpty: string;
    chatPlaceholder: string;
    privatePlaceholder: string;
    sendBtn: string;
    voiceStart: string;
    voiceStop: string;
    privateBannerTitle: string;
    privateBannerDesc: string;
    exitPrivateBtn: string;
    enterPrivateBtn: string;
    historyTitle: string;
    settingsTitle: string;
    memoriesTitle: string;
    scenesTitle: string;
    appearanceTitle: string;
    adminTitle: string;
    aiTransparencyNote: string;
    mockBadge: string;
    liveBadge: string;
    listeningStatus: string;
    speakingStatus: string;
    thinkingStatus: string;
    earsCoveredStatus: string;
    postureStand: string;
    postureSit: string;
    lowPower3d: string;
    themeToggle: string;
    logoutBtn: string;
    modes: Record<ConversationMode, string>;
  }
> = {
  uz: {
    langName: "O‘zbek tili",
    tagline: "TWO FRIENDS. ONE YOU.",
    chooseLanguage: "Muloqot tilini tanlang",
    languageSubtitle: "Interfeys, ovoz va ikki virtual do‘stingiz shu tilda muloqot qiladi.",
    continueBtn: "Davom etish",
    authTitle: "TRION dunyosiga kiring",
    authSubtitle: "Ikkita mustaqil AI do‘st — bitta jonli makon.",
    loginTab: "Kirish",
    registerTab: "Ro‘yxatdan o‘tish",
    emailLabel: "Email manzil",
    passwordLabel: "Parol (kamida 8 belgi)",
    displayNameLabel: "Ismingiz",
    loginBtn: "Tizimga kirish",
    registerBtn: "Hisob yaratish",
    demoBypassBtn: "Server ulanmagan — Demo sahnani ko‘rish",
    namingTitle: "Virtual do‘stlaringizga ism bering",
    namingSubtitle:
      "Qahramonlarda oldindan ism yo‘q. Ikkalasiga o‘zingiz istagan alohida ism bering.",
    malePlaceholder: "Birinchi qahramon ismi (Erkak)",
    femalePlaceholder: "Ikkinchi qahramon ismi (Ayol)",
    saveNamesBtn: "Ismlarni saqlash va boshlash",
    nameErrorDistinct: "Ikkala qahramonga bir xil ism berish mumkin emas.",
    nameErrorEmpty: "Iltimos, ikkala ismni ham kamida 2 ta harfdan kiriting.",
    chatPlaceholder: "Yozing yoki 'Qulog'ingni yopib tur...' deb maxfiy rejimni oching...",
    privatePlaceholder: "Maxfiy xabar yozing (sherigi eshitmaydi va ko‘rmaydi)...",
    sendBtn: "Yuborish",
    voiceStart: "Ovozli kirish",
    voiceStop: "To‘xtatish",
    privateBannerTitle: "MAXFIY SUHBAT (PRIVATE MODE)",
    privateBannerDesc:
      "Ikkinchi agent kontekstdan, xotiradan va loglardan to‘liq ajratilgan.",
    exitPrivateBtn: "Sherikni qaytarish",
    enterPrivateBtn: "Maxfiy suhbat",
    historyTitle: "Suhbat tarixi",
    settingsTitle: "Sozlamalar",
    memoriesTitle: "Xotira (Memory)",
    scenesTitle: "4 Fasl & Tong/Tun",
    appearanceTitle: "Kiyim va Tashqi ko‘rinish",
    adminTitle: "Admin Panel",
    aiTransparencyNote:
      "TRION qahramonlari sun'iy intellekt agentlaridir — ular haqiqiy inson emas.",
    mockBadge: "Demo/Mock AI rejimi (API kalit ulanmagan)",
    liveBadge: "Live AI API faol",
    listeningStatus: "Tinglamoqda",
    speakingStatus: "Gapirmoqda",
    thinkingStatus: "O‘ylamoqda",
    earsCoveredStatus: "Qulog‘i yopiq (ajratilgan)",
    postureStand: "Turish",
    postureSit: "O‘tirish",
    lowPower3d: "Yengil 3D rejim",
    themeToggle: "Mavzu (Dark/Light)",
    logoutBtn: "Chiqish",
    modes: {
      friends: "Friends Mode",
      private: "Private Mode",
      learning: "Learning Mode",
      fun: "Fun Mode",
      deep_talk: "Deep Talk",
      free: "Free Mode",
    },
  },
  ru: {
    langName: "Русский язык",
    tagline: "TWO FRIENDS. ONE YOU.",
    chooseLanguage: "Выберите язык общения",
    languageSubtitle: "Интерфейс, голос и оба виртуальных друга будут работать на этом языке.",
    continueBtn: "Продолжить",
    authTitle: "Добро пожаловать в TRION",
    authSubtitle: "Два независимых ИИ-друга — одно живое пространство.",
    loginTab: "Вход",
    registerTab: "Регистрация",
    emailLabel: "Электронная почта",
    passwordLabel: "Пароль (минимум 8 символов)",
    displayNameLabel: "Ваше имя",
    loginBtn: "Войти",
    registerBtn: "Создать аккаунт",
    demoBypassBtn: "Открыть Demo-сцену без сервера",
    namingTitle: "Назовите своих виртуальных друзей",
    namingSubtitle: "У персонажей нет заранее заданных имён. Дайте каждому уникальное имя.",
    malePlaceholder: "Имя первого друга (Муж.)",
    femalePlaceholder: "Имя второго друга (Жен.)",
    saveNamesBtn: "Сохранить имена и начать",
    nameErrorDistinct: "Имена двух персонажей должны отличаться.",
    nameErrorEmpty: "Введите оба имени (минимум 2 символа).",
    chatPlaceholder: "Напишите сообщение или «Закрой уши, есть секрет»...",
    privatePlaceholder: "Приватное сообщение (второй агент полностью изолирован)...",
    sendBtn: "Отправить",
    voiceStart: "Голос",
    voiceStop: "Стоп",
    privateBannerTitle: "ПРИВАТНЫЙ РЕЖИМ (PRIVATE MODE)",
    privateBannerDesc: "Второй агент полностью изолирован от контекста, памяти и логов.",
    exitPrivateBtn: "Вернуть напарника",
    enterPrivateBtn: "Приватный чат",
    historyTitle: "История",
    settingsTitle: "Настройки",
    memoriesTitle: "Память",
    scenesTitle: "4 Сезона и Утро/Ночь",
    appearanceTitle: "Одежда и Внешность",
    adminTitle: "Админ-панель",
    aiTransparencyNote: "Персонажи TRION — это ИИ-агенты, а не настоящие люди.",
    mockBadge: "Demo/Mock ИИ режим (API-ключ не подключён)",
    liveBadge: "Live AI API активен",
    listeningStatus: "Слушает",
    speakingStatus: "Говорит",
    thinkingStatus: "Думает",
    earsCoveredStatus: "Уши закрыты (изолирован)",
    postureStand: "Стоя",
    postureSit: "Сидя",
    lowPower3d: "Лёгкий 3D режим",
    themeToggle: "Тема (Dark/Light)",
    logoutBtn: "Выйти",
    modes: {
      friends: "Friends Mode",
      private: "Private Mode",
      learning: "Learning Mode",
      fun: "Fun Mode",
      deep_talk: "Deep Talk",
      free: "Free Mode",
    },
  },
  en: {
    langName: "English",
    tagline: "TWO FRIENDS. ONE YOU.",
    chooseLanguage: "Choose your language",
    languageSubtitle: "The interface, voice, and both virtual friends will communicate in this language.",
    continueBtn: "Continue",
    authTitle: "Enter TRION",
    authSubtitle: "Two independent AI companions — one shared world.",
    loginTab: "Sign In",
    registerTab: "Create Account",
    emailLabel: "Email address",
    passwordLabel: "Password (min 8 chars)",
    displayNameLabel: "Your name",
    loginBtn: "Sign In",
    registerBtn: "Create Account",
    demoBypassBtn: "Preview Demo Stage without Backend",
    namingTitle: "Name your two companions",
    namingSubtitle: "Characters have no preset names. Choose distinct names for each friend.",
    malePlaceholder: "First companion name (Male)",
    femalePlaceholder: "Second companion name (Female)",
    saveNamesBtn: "Save names & enter stage",
    nameErrorDistinct: "Both companions must have different names.",
    nameErrorEmpty: "Please enter at least 2 characters for both names.",
    chatPlaceholder: "Type a message or say 'Cover your ears, I have a secret'...",
    privatePlaceholder: "Private message (partner is strictly isolated)...",
    sendBtn: "Send",
    voiceStart: "Voice",
    voiceStop: "Stop",
    privateBannerTitle: "PRIVATE MODE ACTIVE",
    privateBannerDesc:
      "The second AI agent is strictly isolated from context, memory, and logs.",
    exitPrivateBtn: "Bring partner back",
    enterPrivateBtn: "Private Mode",
    historyTitle: "History",
    settingsTitle: "Settings",
    memoriesTitle: "Memory",
    scenesTitle: "4 Seasons & Day/Night",
    appearanceTitle: "Outfits & Style",
    adminTitle: "Admin Panel",
    aiTransparencyNote: "TRION companions are transparent AI agents, not biological humans.",
    mockBadge: "Demo/Mock AI Mode (No API key configured)",
    liveBadge: "Live AI API Active",
    listeningStatus: "Listening",
    speakingStatus: "Speaking",
    thinkingStatus: "Thinking",
    earsCoveredStatus: "Ears covered (isolated)",
    postureStand: "Stand",
    postureSit: "Sit",
    lowPower3d: "Low-Power 3D",
    themeToggle: "Theme (Dark/Light)",
    logoutBtn: "Sign Out",
    modes: {
      friends: "Friends Mode",
      private: "Private Mode",
      learning: "Learning Mode",
      fun: "Fun Mode",
      deep_talk: "Deep Talk",
      free: "Free Mode",
    },
  },
};
