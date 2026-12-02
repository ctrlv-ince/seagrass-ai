import { useEffect, useRef, useState, type FormEvent } from "react";
import { Expand, Send, Sparkles, Volume2, VolumeX, Waves } from "lucide-react";
import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import apiClient from "../api/client";

type Message = { role: "user" | "assistant"; content: string };
type CompanionState = "idle" | "noticing" | "guiding" | "thinking" | "speaking" | "offline" | "quiet";

const suggestions = ["What can you help me with?", "How does a species scan work?", "What does wave attenuation mean?"];

function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*")) return <em key={index}>{part.slice(1, -1)}</em>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>;
    return part;
  });
}

function FormattedReply({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) { index += 1; continue; }

    const isTableDivider = (value: string) => /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(value.trim());
    if (line.includes("|") && index + 1 < lines.length && isTableDivider(lines[index + 1])) {
      const rows = [line];
      index += 2;
      while (index < lines.length && lines[index].trim().includes("|")) rows.push(lines[index++].trim());
      const cells = (row: string) => row.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
      const headers = cells(rows[0]);
      const bodyRows = rows.slice(1).map(cells);
      blocks.push(
        <div className="sprig-markdown-table" role="region" aria-label="Sprig response table" tabIndex={0} key={`table-${index}`}>
          <table><thead><tr>{headers.map((cell, cellIndex) => <th key={cellIndex}>{renderInline(cell)}</th>)}</tr></thead>
            <tbody>{bodyRows.map((row, rowIndex) => <tr key={rowIndex}>{headers.map((_, cellIndex) => <td key={cellIndex}>{renderInline(row[cellIndex] ?? "")}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && /^\s*[-*]\s+/.test(lines[index])) items.push(lines[index++].replace(/^\s*[-*]\s+/, ""));
      blocks.push(<ul key={`list-${index}`}>{items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item)}</li>)}</ul>);
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      const HeadingTag = heading[1].length === 1 ? "h3" : "h4";
      blocks.push(<HeadingTag key={`heading-${index}`}>{renderInline(heading[2])}</HeadingTag>);
      index += 1;
      continue;
    }

    blocks.push(<p key={`paragraph-${index}`}>{renderInline(line.replace(/\s*\\\s*$/, ""))}</p>);
    index += 1;
  }
  return <div className="sprig-formatted-reply">{blocks}</div>;
}

function toSpokenText(text: string): string {
  return text
    .replace(/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/gm, "")
    .replace(/^\s*\|([^\n]+)\|\s*$/gm, (_row, cells: string) => cells.split("|").map((cell) => cell.trim()).filter(Boolean).join(". "))
    .replace(/^\s*#{1,3}\s*/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\|/g, ". ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D\u20E3]/gu, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?;:])/g, "$1")
    .trim();
}

function Sprig({ state, speech, lastQuestion, expanded, hasMoved, isSpeaking, isSpeechLoading, onToggleExpanded, onToggleSpeech }: { state: CompanionState; speech: string; lastQuestion?: string; expanded: boolean; hasMoved: boolean; isSpeaking: boolean; isSpeechLoading: boolean; onToggleExpanded: () => void; onToggleSpeech: () => void }) {
  return (
    <div className={`sprig-stage sprig-state-${state} ${hasMoved ? "sprig-shifted" : ""}`}>
      <div className="sprig-orbit sprig-orbit-one" />
      <div className="sprig-orbit sprig-orbit-two" />
      <div className="sprig-bubble sprig-bubble-one" />
      <div className="sprig-bubble sprig-bubble-two" />
      <div className="sprig-character-position">
      <svg viewBox="0 0 420 500" className="sprig-character" role="img" aria-label={`Sprig, your animated seagrass companion, is ${state}`}>
        <defs>
          <linearGradient id="sprigBody" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#d1fae5" /><stop offset="1" stopColor="#5eead4" /></linearGradient>
          <linearGradient id="sprigLeaf" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#5eead4" /><stop offset="1" stopColor="#0f766e" /></linearGradient>
          <radialGradient id="sprigGlow"><stop stopColor="#99f6e4" stopOpacity=".7" /><stop offset="1" stopColor="#99f6e4" stopOpacity="0" /></radialGradient>
        </defs>
        <ellipse cx="210" cy="439" rx="124" ry="23" fill="#0f766e" opacity=".12" />
        <circle cx="210" cy="260" r="185" fill="url(#sprigGlow)" />
        <g className="sprig-leaves">
          <path d="M204 344C195 247 136 153 126 72c62 48 106 129 99 266" fill="url(#sprigLeaf)" stroke="#0f766e" strokeWidth="5" strokeLinejoin="round" />
          <path d="M216 343c1-114 59-215 117-270-2 94-48 202-101 286" fill="#14b8a6" stroke="#0f766e" strokeWidth="5" strokeLinejoin="round" />
          <path d="M202 362C167 269 88 229 44 216c38 72 92 125 158 167" fill="#2dd4bf" stroke="#0f766e" strokeWidth="5" strokeLinejoin="round" />
          <path d="M224 361c34-68 100-100 155-111-31 63-80 108-163 149" fill="#0d9488" stroke="#0f766e" strokeWidth="5" strokeLinejoin="round" />
          <path d="M210 366c-8-105-20-172-11-250 23 69 34 159 23 253" fill="#99f6e4" stroke="#0f766e" strokeWidth="5" strokeLinejoin="round" />
        </g>
        <g className="sprig-body">
          <ellipse cx="210" cy="330" rx="101" ry="113" fill="url(#sprigBody)" stroke="#0f766e" strokeWidth="7" />
          <ellipse cx="173" cy="292" rx="12" ry="16" fill="#134e4a" className="sprig-eye" />
          <ellipse cx="247" cy="292" rx="12" ry="16" fill="#134e4a" className="sprig-eye" />
          <path className="sprig-mouth" d="M194 329 Q210 346 226 329" fill="none" stroke="#0f766e" strokeWidth="5" strokeLinecap="round" />
          <ellipse cx="145" cy="325" rx="15" ry="9" fill="#fb7185" opacity=".48" />
          <ellipse cx="275" cy="325" rx="15" ry="9" fill="#fb7185" opacity=".48" />
          <path d="M177 402c-14 15-26 20-39 18m95-18c14 15 26 20 39 18" fill="none" stroke="#0f766e" strokeWidth="7" strokeLinecap="round" />
        </g>
        <path d="M104 171c-12-9-16-22-11-39 19 9 25 22 19 40m195-22c-4-17 2-29 19-39 7 18 2 31-15 41" fill="#ccfbf1" stroke="#0f766e" strokeWidth="4" />
      </svg>
      </div>
      <div className={`sprig-dialogue ${speech.length > 180 || speech.includes("|") ? "sprig-dialogue-long" : ""} ${speech.includes("|") ? "sprig-dialogue-table" : ""} ${expanded ? "sprig-dialogue-expanded" : ""}`} role="status" aria-live="polite">
        <div className="sprig-dialogue-heading"><div className="sprig-dialogue-label"><Volume2 className="h-3.5 w-3.5" /> {state === "thinking" ? "Thinking" : state === "offline" ? "Offline" : state === "speaking" ? "Sprig says" : "Sprig"}</div>{state !== "thinking" && <button type="button" className="sprig-listen-button" onClick={onToggleSpeech} aria-label={isSpeaking ? "Stop Sprig's spoken reply" : isSpeechLoading ? "Cancel audio preparation" : "Listen to Sprig's reply"} aria-pressed={isSpeaking}>{isSpeaking ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}{isSpeaking ? "Stop" : isSpeechLoading ? "Preparing…" : "Listen"}</button>}</div>
        <div className="sprig-dialogue-body">
          {state === "thinking" ? <p>Hmm, let me think about that…</p> : <FormattedReply text={speech} />}
          {state === "noticing" && <span className="sprig-noticing-note">Looking at this with you</span>}
          {lastQuestion && state !== "thinking" && <p className="sprig-last-question">You asked: {lastQuestion}</p>}
          {state === "offline" && <div className="mt-3 flex flex-wrap gap-2"><Link to="/species" className="rounded-full bg-teal-50 px-3 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300">Species Guide</Link><Link to="/surveys" className="rounded-full bg-teal-50 px-3 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100 dark:bg-teal-950 dark:text-teal-300">Saved surveys</Link></div>}
        </div>
        {(expanded || speech.length > 180 || speech.includes("|")) && <button type="button" className="sprig-read-more" onClick={onToggleExpanded}>{expanded ? "Close full reply" : "Read full reply"}<Expand className="h-3.5 w-3.5" /></button>}
      </div>
    </div>
  );
}

export function AICompanion() {
  const [companionState, setCompanionState] = useState<CompanionState>("guiding");
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: "Hi, I’m Sprig! 🌱 I can help you explore Seagrass\nand understand your fieldwork." },
  ]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [expandedReply, setExpandedReply] = useState(false);
  const [hasMoved, setHasMoved] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSpeechLoading, setIsSpeechLoading] = useState(false);
  const stateTimerRef = useRef<number | undefined>(undefined);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const speechRequestRef = useRef<AbortController | null>(null);

  function stopSpokenReply() {
    speechRequestRef.current?.abort();
    speechRequestRef.current = null;
    audioRef.current?.pause();
    if (audioRef.current) audioRef.current.src = "";
    audioRef.current = null;
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = null;
    setIsSpeaking(false);
    setIsSpeechLoading(false);
  }

  async function toggleSpokenReply() {
    if (isSpeaking || isSpeechLoading) {
      stopSpokenReply();
      return;
    }

    const text = toSpokenText(latestReply);
    if (!text) return;
    const controller = new AbortController();
    speechRequestRef.current = controller;
    setError("");
    setIsSpeechLoading(true);
    try {
      const { data } = await apiClient.post<Blob>("/companion/speech", { text }, {
        responseType: "blob",
        signal: controller.signal,
      });
      if (speechRequestRef.current !== controller) return;
      const audioUrl = URL.createObjectURL(data);
      audioUrlRef.current = audioUrl;
      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      audio.onended = () => {
        if (audioRef.current === audio) stopSpokenReply();
      };
      audio.onerror = () => {
        if (audioRef.current === audio) {
          stopSpokenReply();
          setError("Sprig could not play the spoken reply.");
        }
      };
      setIsSpeechLoading(false);
      setIsSpeaking(true);
      await audio.play();
    } catch (requestError: unknown) {
      if (controller.signal.aborted) return;
      stopSpokenReply();
      const request = requestError as { response?: { data?: Blob | { detail?: string } } };
      const responseData = request.response?.data;
      let detail: string | undefined;
      if (responseData instanceof Blob) {
        try { detail = (JSON.parse(await responseData.text()) as { detail?: string }).detail; } catch { /* Keep the fallback message. */ }
      } else {
        detail = responseData?.detail;
      }
      setError(detail || "Sprig could not play the spoken reply. Check the speech service setup and try again.");
    }
  }

  function showTemporaryState(state: CompanionState, duration: number, returnTo: CompanionState = "idle") {
    window.clearTimeout(stateTimerRef.current);
    setCompanionState(state);
    stateTimerRef.current = window.setTimeout(() => setCompanionState(returnTo), duration);
  }

  useEffect(() => {
    setCompanionState("speaking");
    setHasMoved(true);
    stateTimerRef.current = window.setTimeout(() => setCompanionState("guiding"), 2600);
    return () => {
      window.clearTimeout(stateTimerRef.current);
      speechRequestRef.current?.abort();
      audioRef.current?.pause();
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
  }, []);

  async function sendMessage(event?: FormEvent, suggested?: string) {
    event?.preventDefault();
    const content = (suggested ?? input).trim();
    if (!content || isSending) return;

    const nextMessages: Message[] = [...messages, { role: "user", content }];
    setMessages(nextMessages);
    stopSpokenReply();
    setExpandedReply(false);
    setInput("");
    setError("");
    setIsSending(true);
    window.clearTimeout(stateTimerRef.current);
    setCompanionState("thinking");
    try {
      const { data } = await apiClient.post<{ reply: string }>("/companion/chat", {
        messages: nextMessages.slice(-20),
      });
      setMessages((current) => [...current, { role: "assistant", content: data.reply }]);
      setHasMoved(true);
      showTemporaryState("speaking", 2400);
    } catch (requestError: unknown) {
      const request = requestError as { response?: { status?: number; data?: { detail?: string } } };
      const detail = request.response?.data?.detail;
      const isOffline = !request.response || request.response.status === 502 || request.response.status === 504;
      setError(detail || "I couldn’t reach Sprig’s companion service. Please try again in a moment.");
      setMessages((current) => [...current, { role: "assistant", content: isOffline ? "Oops, I lost my connection for a moment. Your message is still here—please try sending it again." : "I couldn’t complete that just now. Please try again in a moment." }]);
      setCompanionState(isOffline ? "offline" : "guiding");
    } finally {
      setIsSending(false);
    }
  }

  const latestReply = messages.length === 1
    ? ["Hi, I’m Sprig! 🌱", "I can help you explore Seagrass", "and understand your fieldwork."].join("\n")
    : [...messages].reverse().find((message) => message.role === "assistant")?.content ?? "Hi, I’m Sprig!";
  const latestQuestion = [...messages].reverse().find((message) => message.role === "user")?.content;

  return (
    <div className="mx-auto flex min-h-[calc(100vh-9rem)] max-w-[1500px] flex-col gap-3 pb-2">
      <header className="flex shrink-0 items-center justify-between gap-4">
        <div><div className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400"><Sparkles className="h-3.5 w-3.5" /> AI Companion</div><h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Spend a moment with Sprig</h1></div>
        <div className="flex items-center gap-2"><span className="hidden items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 sm:inline-flex"><Waves className="h-4 w-4 text-teal-600" /> Your Seagrass fieldwork sidekick</span><button type="button" onClick={() => { stopSpokenReply(); window.clearTimeout(stateTimerRef.current); setCompanionState("quiet"); }} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300" aria-label="Quiet Sprig">Quiet</button></div>
      </header>

      <main className="sprig-companion-scene relative flex min-h-[610px] flex-1 flex-col overflow-hidden rounded-3xl border border-teal-100 bg-gradient-to-b from-cyan-50 via-teal-50 to-emerald-100 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:via-teal-950/40 dark:to-slate-950">
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-teal-500/10 to-transparent dark:from-teal-800/10" />
        <div className="relative z-10 flex items-start justify-between gap-4 p-5 sm:p-7"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-teal-800 dark:text-teal-300">Your fieldwork sidekick</p><h2 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white sm:text-3xl">Hi, I’m Sprig!</h2><p className="mt-1 max-w-xs text-sm leading-5 text-slate-600 dark:text-slate-300">Ask me about Seagrass, your workflow, or what a result means.</p></div><span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/80 bg-white/75 px-3 py-1.5 text-[11px] font-semibold capitalize text-slate-700 shadow-sm dark:border-slate-700 dark:bg-slate-900/75 dark:text-slate-200"><span className={`h-2 w-2 rounded-full ${companionState === "offline" ? "bg-amber-500" : "bg-emerald-500"}`} />{companionState === "offline" ? "offline" : companionState}</span></div>

        {companionState === "quiet" ? (
          <div className="relative z-10 m-auto rounded-2xl border border-white/70 bg-white/75 px-8 py-6 text-center shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/80"><p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Sprig is taking a quiet moment.</p><button type="button" onClick={() => setCompanionState("idle")} className="mt-3 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500">Bring Sprig back</button></div>
        ) : <Sprig state={companionState} speech={latestReply} lastQuestion={latestQuestion} expanded={expandedReply} hasMoved={hasMoved} isSpeaking={isSpeaking} isSpeechLoading={isSpeechLoading} onToggleExpanded={() => setExpandedReply((expanded) => !expanded)} onToggleSpeech={() => void toggleSpokenReply()} />}

        <div className="sprig-controls relative z-20 mx-auto mb-5 mt-auto w-full max-w-3xl px-4 sm:px-6">
          {messages.length === 1 && !isSending && <div className="mb-2 flex flex-wrap gap-2">{suggestions.map((suggestion) => <button key={suggestion} type="button" onClick={() => void sendMessage(undefined, suggestion)} className="rounded-full border border-white/80 bg-white/70 px-3 py-1.5 text-left text-[11px] text-teal-900 shadow-sm transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:border-slate-700 dark:bg-slate-900/70 dark:text-teal-200">{suggestion}</button>)}</div>}
          <form onSubmit={(event) => void sendMessage(event)} className="flex items-end gap-2 rounded-2xl border border-white/80 bg-white/75 p-2 shadow-lg shadow-teal-900/5 backdrop-blur-md focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-500/20 dark:border-slate-700 dark:bg-slate-900/80">
            <label htmlFor="sprig-message" className="sr-only">Message Sprig</label><textarea id="sprig-message" rows={1} maxLength={2000} value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} placeholder="Say something to Sprig…" className="max-h-28 min-h-10 flex-1 resize-y bg-transparent px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100" />
            <button type="submit" disabled={!input.trim() || isSending} aria-label="Send message" className="mb-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-40"><Send className="h-4 w-4" /></button>
          </form>
          <div className="mt-2 flex items-center justify-between gap-2 px-1"><p className="text-[10px] text-slate-500 dark:text-slate-400">Sprig replies in the speech bubble. He can’t see your data unless you share it here.</p>{error && <p role="status" className="text-right text-[10px] text-amber-700 dark:text-amber-400">{error}</p>}</div>
        </div>
      </main>
    </div>
  );
}
