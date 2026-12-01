import React, { useState } from "react";
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

type Lang = "uz" | "ru" | "en";

const COPY: Record<Lang, { subtitle: string; placeholder: string; send: string; priv: string }> = {
  uz: {
    subtitle: "Ikkita virtual do‘st. Bitta siz.",
    placeholder: "Xabar yozing...",
    send: "Yuborish",
    priv: "Maxfiy rejim",
  },
  ru: {
    subtitle: "Два виртуальных друга. Один ты.",
    placeholder: "Напишите сообщение...",
    send: "Отправить",
    priv: "Приватный режим",
  },
  en: {
    subtitle: "Two Friends. One You.",
    placeholder: "Write a message...",
    send: "Send",
    priv: "Private Mode",
  },
};

export default function TrionMobileScreen() {
  const [lang, setLang] = useState<Lang>("uz");
  const [maleName] = useState("Amir");
  const [femaleName] = useState("Laylo");
  const [privateMode, setPrivateMode] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Array<{ id: string; sender: string; text: string }>>([]);

  const t = COPY[lang];
  const apiUrl = process.env.EXPO_PUBLIC_API_URL || "http://localhost:8000";

  const sendDemoOrApi = () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    setInput("");
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: "You", text: trimmed },
      {
        id: `a-${Date.now()}`,
        sender: privateMode ? femaleName : maleName,
        text: privateMode
          ? `[Private Mobile Preview] ${femaleName} hears only you (${apiUrl}).`
          : `[Mobile Preview] ${maleName} & ${femaleName} received: "${trimmed}"`,
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.brand}>TRION</Text>
        <Text style={styles.subtitle}>{t.subtitle}</Text>
        <View style={styles.langRow}>
          {(["uz", "ru", "en"] as Lang[]).map((code) => (
            <TouchableOpacity
              key={code}
              onPress={() => setLang(code)}
              style={[styles.pill, lang === code && styles.pillActive]}
            >
              <Text style={[styles.pillText, lang === code && styles.pillTextActive]}>
                {code.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            onPress={() => setPrivateMode((v) => !v)}
            style={[styles.pill, privateMode && styles.privPill]}
          >
            <Text style={styles.pillText}>{t.priv}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.stageRow}>
        <View style={[styles.avatarCard, privateMode && styles.avatarMuted]}>
          <Text style={styles.avatarInitial}>{maleName.slice(0, 2).toUpperCase()}</Text>
          <Text style={styles.avatarName}>{maleName}</Text>
          <Text style={styles.avatarState}>{privateMode ? "Ears Covered" : "Listening"}</Text>
        </View>
        <View style={styles.avatarCard}>
          <Text style={styles.avatarInitial}>{femaleName.slice(0, 2).toUpperCase()}</Text>
          <Text style={styles.avatarName}>{femaleName}</Text>
          <Text style={styles.avatarState}>{privateMode ? "Private 1:1" : "Listening"}</Text>
        </View>
      </View>

      <ScrollView style={styles.feed} contentContainerStyle={{ gap: 10, paddingBottom: 16 }}>
        {messages.map((m) => (
          <View
            key={m.id}
            style={[styles.bubble, m.sender === "You" ? styles.userBubble : styles.aiBubble]}
          >
            <Text style={styles.senderLabel}>{m.sender}</Text>
            <Text style={m.sender === "You" ? styles.userText : styles.aiText}>{m.text}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={styles.inputRow}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder={t.placeholder}
          placeholderTextColor="#B9C0CE88"
          style={styles.input}
        />
        <TouchableOpacity onPress={sendDemoOrApi} style={styles.sendBtn}>
          <Text style={styles.sendText}>{t.send}</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#111522", paddingHorizontal: 16 },
  header: { paddingTop: 12, paddingBottom: 10, borderBottomWidth: 1, borderColor: "#252C40" },
  brand: { color: "#F4F5F7", fontSize: 22, fontWeight: "700", letterSpacing: 5 },
  subtitle: { color: "#B9C0CE", fontSize: 12, marginTop: 2 },
  langRow: { flexDirection: "row", gap: 8, marginTop: 10, flexWrap: "wrap" },
  pill: {
    borderWidth: 1,
    borderColor: "#B9C0CE44",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  pillActive: { backgroundColor: "#F4F5F7", borderColor: "#F4F5F7" },
  privPill: { backgroundColor: "#6B3F00", borderColor: "#F59E0B" },
  pillText: { color: "#F4F5F7", fontSize: 11, fontWeight: "600" },
  pillTextActive: { color: "#111522" },
  stageRow: { flexDirection: "row", gap: 12, marginVertical: 14 },
  avatarCard: {
    flex: 1,
    backgroundColor: "#252C40",
    borderRadius: 20,
    padding: 16,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#B9C0CE33",
  },
  avatarMuted: { opacity: 0.45 },
  avatarInitial: { color: "#F4F5F7", fontSize: 22, fontWeight: "700" },
  avatarName: { color: "#F4F5F7", fontSize: 14, fontWeight: "600", marginTop: 6 },
  avatarState: { color: "#B9C0CE", fontSize: 11, marginTop: 2 },
  feed: { flex: 1 },
  bubble: { borderRadius: 16, padding: 12, maxWidth: "88%" },
  userBubble: { alignSelf: "flex-end", backgroundColor: "#F4F5F7" },
  aiBubble: { alignSelf: "flex-start", backgroundColor: "#252C40" },
  senderLabel: { fontSize: 10, color: "#B9C0CE", marginBottom: 3 },
  userText: { color: "#111522", fontSize: 14 },
  aiText: { color: "#F4F5F7", fontSize: 14 },
  inputRow: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 12,
    alignItems: "center",
  },
  input: {
    flex: 1,
    backgroundColor: "#252C40",
    color: "#F4F5F7",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendBtn: {
    backgroundColor: "#F4F5F7",
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  sendText: { color: "#111522", fontWeight: "700", fontSize: 13 },
});
