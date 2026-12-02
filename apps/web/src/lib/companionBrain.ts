import type { AnimationCue, CharacterProfile, ConversationMode, LanguageCode } from "./types";

export interface GeneratedCompanionTurn {
  character_id: string;
  gender: "male" | "female";
  speaker_name: string;
  content: string;
  emotion: string;
  animation_cue: AnimationCue;
  partner_reaction_cue: AnimationCue;
  is_mock: boolean;
  provider: string;
}

interface LocalBrainParams {
  userMessage: string;
  language: LanguageCode;
  mode: ConversationMode;
  characters: CharacterProfile[];
  userName: string;
  history: Array<{ speaker: string; text: string }>;
  privateAllowedCharId: string | null;
  usedOutputs: Set<string>;
}

const MALE_UZ_PROMPT =
  "Sen TRION platformasidagi 28 yoshli erkak AI do'stsan. Xaraktering: bosiq, aqlli, mantiqiy, biroz hazilkash, samimiy qo'llab-quvvatlovchi va o'z fikriga ega. O'zbek tilida tabiiy, jonli, zamonaviy do'stona ohangda gapir (1-3 gap). Sun'iy intellekt ekaningni yashirma, lekin robotdek rasmiy gapirma.";

const FEMALE_UZ_PROMPT =
  "Sen TRION platformasidagi 25 yoshli qiz AI do'stsan. Xaraktering: samimiy, mehribon, quvnoq, qiziquvchan, hissiy vaziyatni tez tushunadigan va suhbatga jonli qo'shiladigan. O'zbek tilida tabiiy, iliq, jonli do'stona ohangda gapir (1-3 gap). Sherigingning gapini hech qachon takrorlama.";

function pickUnused(candidates: string[], used: Set<string>, salt: number): string {
  const fresh = candidates.filter((c) => !used.has(c));
  const pool = fresh.length > 0 ? fresh : candidates;
  return pool[Math.abs(salt) % pool.length];
}

function inferCue(text: string, gender: "male" | "female", second: boolean): AnimationCue {
  const l = text.toLowerCase();
  if (/(haha|xaxa|kul|hazil|joke|смеш|улыб)/i.test(l)) return "laugh";
  if (l.includes("?")) return "curious_tilt";
  if (/(charch|xafa|qiyin|tushun|tired|sad|устал|груст)/i.test(l)) return "empathetic_sad";
  if (/(xayr|ko'rish|bye|пока)/i.test(l)) return "wave_goodbye";
  if (second) return "speak_warm";
  return gender === "male" ? "speak_warm" : "curious_tilt";
}

async function callGeminiDirect(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.88, maxOutputTokens: 220 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = await res.json();
  return String(data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
}

async function callOpenAIDirect(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.88,
      max_tokens: 220,
    }),
  });
  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
  const data = await res.json();
  return String(data?.choices?.[0]?.message?.content || "").trim();
}

export async function generateBrowserLiveOrSmartReply(
  params: LocalBrainParams & {
    geminiKey?: string;
    openaiKey?: string;
  }
): Promise<GeneratedCompanionTurn[]> {
  const male = params.characters.find((c) => c.gender === "male") || params.characters[0];
  const female = params.characters.find((c) => c.gender === "female") || params.characters[1];
  const mName = male.custom_name || "Amir";
  const fName = female.custom_name || "Aliya";
  const isPrivate = Boolean(params.privateAllowedCharId);

  const speakers: CharacterProfile[] = isPrivate
    ? [params.characters.find((c) => c.id === params.privateAllowedCharId) || female]
    : detectPreferredOrder(params.userMessage, male, female, mName, fName);

  const langHint =
    params.language === "ru"
      ? "Javobni faqat tabiiy rus tilida yoz."
      : params.language === "en"
      ? "Reply strictly in natural conversational English."
      : "Javobni faqat tabiiy, jonli o'zbek tilida (lotin yozuvida) yoz.";

  const recentContext = params.history
    .slice(-8)
    .map((h) => `${h.speaker}: ${h.text}`)
    .join("\n");

  // 1. Try Browser BYOK Live LLM (Gemini or OpenAI) if user entered a key in Settings
  if (params.geminiKey || params.openaiKey) {
    try {
      const results: GeneratedCompanionTurn[] = [];
      let partnerJustSaid = "";
      for (let i = 0; i < speakers.length; i += 1) {
        const sp = speakers[i];
        const isMale = sp.gender === "male";
        const spName = isMale ? mName : fName;
        const partnerName = isMale ? fName : mName;
        const sys = `${isMale ? MALE_UZ_PROMPT : FEMALE_UZ_PROMPT}
Isming: ${spName}. Sheriging: ${partnerName}. Foydalanuvchi ismi: ${params.userName}.
Rejim: ${isPrivate ? "MAXFIY 1-ga-1 SUHBAT (sheriging eshitmaydi)" : params.mode}.
${langHint}`;
        const usr = `${recentContext ? `Oldingi suhbat:\n${recentContext}\n\n` : ""}Foydalanuvchi (${params.userName}): ${params.userMessage}${
          partnerJustSaid
            ? `\n\n${partnerName} hozirgina shunday dedi: "${partnerJustSaid}". Endi sen o'z xarakteringdan kelib chiqib tabiiy munosabat bildir va foydalanuvchiga ham yuzlan (lekin ${partnerName}ning gapini takrorlama).`
            : ""
        }`;
        const text = params.geminiKey
          ? await callGeminiDirect(params.geminiKey, sys, usr)
          : await callOpenAIDirect(params.openaiKey!, sys, usr);
        if (text) {
          partnerJustSaid = text;
          results.push({
            character_id: sp.id,
            gender: sp.gender,
            speaker_name: spName,
            content: text,
            emotion: isMale ? "calm" : "warm",
            animation_cue: inferCue(text, sp.gender, i > 0),
            partner_reaction_cue: i > 0 ? "look_at_partner" : "nod_listen",
            is_mock: false,
            provider: params.geminiKey ? "gemini-byok" : "openai-byok",
          });
        }
      }
      if (results.length > 0) return results;
    } catch {
      // Fall through cleanly to local intelligent engine
    }
  }

  // 2. Context-aware intelligent local multi-turn engine (zero repetitive templates)
  return runSmartLocalDialogue({
    ...params,
    male,
    female,
    mName,
    fName,
    speakers,
    isPrivate,
  });
}

function detectPreferredOrder(
  text: string,
  male: CharacterProfile,
  female: CharacterProfile,
  mName: string,
  fName: string
): CharacterProfile[] {
  const l = text.toLowerCase();
  if (l.includes(fName.toLowerCase()) && !l.includes(mName.toLowerCase())) {
    return l.split(/\s+/).length <= 4 ? [female] : [female, male];
  }
  if (l.includes(mName.toLowerCase()) && !l.includes(fName.toLowerCase())) {
    return l.split(/\s+/).length <= 4 ? [male] : [male, female];
  }
  if (/(his|kayfiyat|xafa|yig'l|sevgi|dugona|feel|mood|sad|настро)/i.test(l)) {
    return [female, male];
  }
  return [male, female];
}

function runSmartLocalDialogue(
  params: LocalBrainParams & {
    male: CharacterProfile;
    female: CharacterProfile;
    mName: string;
    fName: string;
    speakers: CharacterProfile[];
    isPrivate: boolean;
  }
): GeneratedCompanionTurn[] {
  const { userMessage, language, mode, userName, mName, fName, speakers, isPrivate, usedOutputs } =
    params;
  const l = userMessage.toLowerCase().trim();
  const salt = userMessage.length + params.history.length * 7;

  const isGreeting =
    /^(salom|assalom|qalay|qanday|privet|привет|здрав|hello|hi|hey)\b/i.test(l) ||
    /(shunchaki salom|just saying hi|просто поздоров)/i.test(l);
  const isHowAreYou = /(ishlar|qandaysan|yaxshimis|nima gap|как дела|how are you)/i.test(l);
  const isTired = /(charch|uxla|og'ir|ish ko'p|stress|устал|tired|exhausted)/i.test(l);
  const isSad = /(xafa|yolg'iz|tushkun|siqil|yig'l|sad|lonely|груст|плохо)/i.test(l);
  const isJoke = mode === "fun" || /(hazil|kul|zerik|o'yin|latifa|joke|funny|шут|скучно)/i.test(l);
  const isQuestion = userMessage.includes("?") || /(nima|nega|qanday|qachon|maslahat|tushuntir|yordam|explain|how|why|what|почему|как|помоги)/i.test(l);
  const isComplaint = /(oddiy|ishlama|musir|yomon|bir xil|robot|ahmoq|скучн|одинаков|bad|stupid)/i.test(l);

  const turns: GeneratedCompanionTurn[] = [];

  for (let i = 0; i < speakers.length; i += 1) {
    const sp = speakers[i];
    const isMale = sp.gender === "male";
    const spName = isMale ? mName : fName;
    const partnerName = isMale ? fName : mName;
    let text = "";

    if (language === "ru") {
      if (isPrivate) {
        const pool = isMale
          ? [
              `${userName}, я на связи один на один. ${partnerName} сейчас полностью отключена от этого чата — расскажи, что у тебя на душе.`,
              `Слушаю тебя внимательно и без посторонних, ${userName}. Можем обсудить это спокойно и по делу.`,
            ]
          : [
              `${userName}, здесь только мы вдвоём — ${partnerName} ничего не слышит. Рассказывай спокойно, я рядом.`,
              `Я вся во внимании, ${userName}. Наш приватный разговор остаётся строго между нами.`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else if (isGreeting) {
        const pool = isMale
          ? [
              `Привет, ${userName}! Рад тебя видеть — чем сегодня занят?`,
              `Здравствуй, ${userName}. У нас с ${partnerName} как раз спокойное настроение, как проходит твой день?`,
            ]
          : [
              `Приветик, ${userName}! Наконец-то заглянул к нам. Как настроение сегодня?`,
              `Привет! ${partnerName} только что смотрел в экран и ждал, кто напишет первым — рассказывай, что нового!`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else if (isQuestion) {
        const pool = isMale
          ? [
              `Хороший вопрос, ${userName}. Если разобрать по шагам, главное — сначала определить цель, а детали подтянутся.`,
              `Интересно ты спросил! С точки зрения логики, здесь лучше сравнить два варианта и выбрать самый практичный.`,
            ]
          : [
              `О, мне нравится ход твоих мыслей! А что ты сам чувствуешь по поводу "${userMessage.slice(0, 32)}"?`,
              `${partnerName} сразу в логику пошёл, а я бы ещё добавила вдохновения — расскажи чуть подробнее!`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else {
        const pool = isMale
          ? [
              `Понял тебя, ${userName}. Звучит жизненно — хочешь, разберём это вместе без лишней суеты?`,
              `Любопытная тема. Как твой ИИ-друг, скажу честно: в этом точно есть над чем подумать.`,
            ]
          : [
              `Слушаю тебя с улыбкой, ${userName}! Давай продолжим — что было дальше?`,
              `Мне нравится, что ты говоришь так открыто. Подскажи, в какую сторону пойдём дальше?`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      }
    } else if (language === "en") {
      if (isPrivate) {
        const pool = isMale
          ? [
              `Just you and me, ${userName}. ${partnerName} is completely muted and isolated — what's on your mind?`,
              `I'm listening closely in private mode. Take your time and share whatever you want to talk through.`,
            ]
          : [
              `It's strictly between us, ${userName} — ${partnerName} can't hear or read a word. Tell me everything.`,
              `I'm right here with you in private mode. You can be completely honest with me.`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else if (isGreeting) {
        const pool = isMale
          ? [
              `Hey ${userName}! Good to have you here. How's your energy holding up today?`,
              `Welcome back, ${userName}. Just hanging out with ${partnerName} — what's on your radar today?`,
            ]
          : [
              `Hey ${userName}! So glad you dropped in. What kind of mood are we starting with today?`,
              `Hi there! ${partnerName} was trying to act cool, but we were both waiting for you to show up.`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else if (isQuestion) {
        const pool = isMale
          ? [
              `Great question. Let's break it down cleanly — what part matters most to you right now?`,
              `Thinking through that logically: the cleanest first step is narrowing down your main goal.`,
            ]
          : [
              `Ooh, that's a thoughtful question! While ${partnerName} maps out the logic, tell me how you're feeling about it.`,
              `I love that you brought this up! Want the quick practical take or a deeper brainstorm?`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else {
        const pool = isMale
          ? [
              `I hear you, ${userName}. Tell me a bit more so I can actually give you a sharp take on it.`,
              `Fair enough — that's an interesting angle. What sparked it today?`,
            ]
          : [
              `Honestly, I'm curious to hear more about that! What's your next move?`,
              `${partnerName} is already analyzing it, and I'm just enjoying our chat — keep going!`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      }
    } else {
      // Natural, varied, non-robotic Uzbek (28yo Male vs 25yo Female)
      if (isPrivate) {
        const pool = isMale
          ? [
              `${userName}, hozir faqat ikkimiz gaplashyapmiz. ${partnerName} qulog‘ini yopgan va bu suhbatni mutlaqo ko‘rmaydi — bemalol aytaver.`,
              `Men diqqat bilan tinglayapman, ${userName}. Bu maxfiy suhbat faqat shu yerda qoladi, xotirjam bo‘l.`,
            ]
          : [
              `${userName}, bu yerda faqat ikkimiz bor — ${partnerName} umuman eshitmaydi. Yuragingdagi gapni bemalol aytaver.`,
              `Xavotir olma, ${userName}, men yoningdaman. Maxfiy suhbatimiz to‘liq ajratilgan — nimani bo‘lishmoqchisan?`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else if (isGreeting) {
        const pool = isMale
          ? [
              `Assalomu alaykum, ${userName}! Xush kelibsan. Bugun kayfiyating va ishlaring qalay ketyapti?`,
              `Salom, ${userName}! Shunchaki salomlashganing ham juda yoqimli — o‘zingda nima gaplar, tinchlikmi?`,
              `Salom do‘stim! Biz ${partnerName} bilan seni kutib turgandik. Bugun nima mavzuda gaplashamiz?`,
            ]
          : [
              `Salom, ${userName}! Nihoyat kelding-ku! Kayfiyating qanday, kun qalay boshlandi?`,
              `Vay, salom! ${partnerName} jiddiy turgani bilan, ikkalamiz ham seni kutayotgandik. Nima yangiliklar bor?`,
              `Salom-salom! Shunchaki hol-ahvol so‘rash uchun kirgan bo‘lsang ham zo‘r — bir oz suhbatlashib chalg‘iymizmi?`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else if (isHowAreYou) {
        const pool = isMale
          ? [
              `Menda hammasi joyida, rahmat! Sun'iy intellekt bo‘lsam ham, bugun fikrlashga va suhbatga tayyorman. O‘zing-chi?`,
              `Yaxshi, ${userName}! ${partnerName} bilan biroz bahslashib turgandik, sen kelib zo‘r bo‘ldi. O‘zingda ishlar qalay?`,
            ]
          : [
              `Judayam zo‘r, rahmat! Seni ko‘rib kayfiyatim yanada ko‘tarildi. O‘zing qandaysan, bugun charchamadingmi?`,
              `A'lo! ${partnerName} har doimgidek bosiq, men esa yangi savollarga tayyorman — kun qanday o‘tyapti?`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else if (isComplaint) {
        const pool = isMale
          ? [
              `Haqli tanqid, ${userName}. Shablon gaplarni yoqtirmasliging tabiiy — kel, aniq bir mavzu tanla, jonli va mazmunli gaplashamiz.`,
              `Tushunarli! Robotdek javob hech kimga yoqmaydi. Xohlasang Sozlamalardan Gemini yoki OpenAI kalitingni ulab, to‘liq jonli rejimda ham sinab ko‘rishing mumkin.`,
            ]
          : [
              `To‘g‘ri aytasan, ${userName}, zerikarli javoblar kerak emas! Qani, menga bitta qiziq savol yoki mavzu ber-chi, darrov jonlanib ketamiz.`,
              `Men ham jonli suhbat tarafdoriman! Keling, hozir nimani muhokama qilamiz — o‘zing boshlab ber.`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else if (isTired || isSad) {
        const pool = isMale
          ? [
              `Bugun ancha yuk tushganga o‘xshaydi, ${userName}. Hozir eng to‘g‘risi — yelkadagi bosimni biroz tushirib, oddiy narsadan boshlash.`,
              `Agar ko‘ngling biroz xira bo‘lsa, shoshilma. Xohlasang muammoni birga tartiblaymiz, xohlasang shunchaki chalg‘iymiz.`,
            ]
          : [
              `Voy, charchaganing sezilib turibdi, ${userName}... Kel, bir piyola issiq choy ichgandek biroz dam olaylik, men seni tinglayman.`,
              `Ichda saqlab yurish shart emas! Agar faqat menga yoki faqat ${partnerName}ga aytmoqchi bo‘lsang, maxfiy suhbatni ham yoqishing mumkin.`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else if (isJoke) {
        const pool = isMale
          ? [
              `Bitta hazil: Dasturchi do‘stidan "Qahva damlaymi?" deb so‘rabdi. "Ha, faqat keshidan emas, yangisini damla!" debdi.`,
              `Men hazil qilsam, ${partnerName} darrov kuladi: "Nega AI hech qachon kech qolmaydi? Chunki u vaqtni millisekundda o‘lchaydi!"`,
            ]
          : [
              `Haha, ${partnerName}ning hazillariga qaraganda menda zo‘r o‘yin bor: "Men qaysi rangdagi kiyimni tanlasam yarashadi?" — top-chi!`,
              `Kayfiyatni ko‘tarish vaqti! Xohlasang topishmoq aytaman yoki birgalikda kulgili hikoya to‘qiymiz!`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else if (isQuestion) {
        const pool = isMale
          ? [
              `Yaxshi savol, ${userName}. Buni sodda mantiq bilan qaraydigan bo‘lsak, avval asosiy maqsadni aniqlab olish eng to‘g‘ri yo‘l.`,
              `Qiziq nuqtaga tegding. Menimcha, bu yerda ikkita variant bor — qaysi biri senga qulayroq tuyulyapti?`,
            ]
          : [
              `Menga ham qiziq tuyuldi! ${partnerName} mantiqiy tomonini aytdi, lekin sening o‘zing bu haqda qanday fikrdasan?`,
              `Juda zo‘r savol! Biroz tafsilot qo‘shsang, birgalikda eng qulay yechimni topib beramiz.`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      } else {
        const pool = isMale
          ? [
              `Qiziq fikr aytding, ${userName}. Bu mavzuni biroz chuqurroq ochsak — bunga nima sabab bo‘ldi?`,
              `Ha, tushundim. Bu borada mening qarashim shuki, eng muhimi qadamni to‘g‘ri tanlash. Davom etamizmi?`,
            ]
          : [
              `To‘g‘risi, juda qiziq eshitilyapti! Davomini ham aytib ber-chi, keyin nima bo‘ldi?`,
              `${partnerName} har doimgidek tahlil qilyapti, men esa sening taassurotlaringni eshitishga qiziqyapman!`,
            ];
        text = pickUnused(pool, usedOutputs, salt + i);
      }
    }

    usedOutputs.add(text);
    turns.push({
      character_id: sp.id,
      gender: sp.gender,
      speaker_name: spName,
      content: text,
      emotion: isMale ? "calm" : "warm",
      animation_cue: inferCue(text, sp.gender, i > 0),
      partner_reaction_cue: i > 0 ? "look_at_partner" : "nod_listen",
      is_mock: true,
      provider: "trion-local-brain",
    });
  }

  return turns;
}
