"use client";

import React, { useEffect, useState } from "react";
import {
  Award,
  CheckCircle2,
  Flame,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Timer,
  Trophy,
  Users,
  XCircle,
  Zap,
} from "lucide-react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { SectionInfoButton } from "@/components/ui/SectionInfoButton";
import { getFirebaseDb } from "@/lib/firebase-client";
import { COFFEE_QUIZ_QUESTIONS } from "@/lib/quiz-questions";
import type { LanguageMode, QuizSession } from "@/lib/types";
import type { GuestCopy } from "@/lib/i18n";

interface CoffeeQuizViewProps {
  tableId: string;
  tableLabel: string;
  guestName: string;
  lang: LanguageMode;
  copy: GuestCopy;
}

const CHOICE_LETTERS = ["A", "B", "C", "D"];
const ROUND_TIME_SEC = 20;

export function CoffeeQuizView({
  tableId,
  tableLabel,
  guestName,
  lang,
  copy,
}: CoffeeQuizViewProps) {
  const [session, setSession] = useState<QuizSession | null>(null);
  const [playerName, setPlayerName] = useState(guestName || "Guest");
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);
  const [lastAnsweredRoundState, setLastAnsweredRoundState] = useState<number | null>(
    null
  );
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [fastAnswerBadge, setFastAnswerBadge] = useState(false);
  const [roundStartMs, setRoundStartMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const db = getFirebaseDb();
    const ref = doc(db, "quiz_sessions", tableId);
    const unsub = onSnapshot(ref, (snap) => {
      if (snap.exists()) {
        const next = snap.data() as QuizSession;
        setSession((prev) => {
          if (!prev || prev.round !== next.round) {
            setRoundStartMs(Date.now());
            setSelectedChoice(null);
            setFastAnswerBadge(false);
          }
          return next;
        });
      } else {
        setSession(null);
      }
    });
    return () => unsub();
  }, [tableId]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);

  const currentQIndex = (session?.question_index ?? 0) % COFFEE_QUIZ_QUESTIONS.length;
  const currentQ = COFFEE_QUIZ_QUESTIONS[currentQIndex];
  const currentRound = session?.round ?? 1;
  const players = Object.values(session?.players ?? {}).sort(
    (a, b) => b.score - a.score
  );
  const topScore = Math.max(1, players[0]?.score ?? 1);

  const cleanPlayerKey = playerName.trim() || guestName || "Guest";
  const activePlayer = session?.players[cleanPlayerKey];
  const alreadyAnsweredThisRound =
    activePlayer?.last_answered_round === currentRound;

  const isRevealed =
    alreadyAnsweredThisRound ||
    (selectedChoice !== null && lastAnsweredRoundState === currentRound);

  const elapsedSec = Math.max(0, (nowMs - roundStartMs) / 1000);
  const timeLeftSec = isRevealed
    ? Math.max(0, ROUND_TIME_SEC - Math.floor(elapsedSec))
    : Math.max(0, ROUND_TIME_SEC - Math.floor(elapsedSec));
  const timerPct = isRevealed
    ? 100
    : Math.max(0, Math.min(100, ((ROUND_TIME_SEC - elapsedSec) / ROUND_TIME_SEC) * 100));

  async function submitAnswer(idx: number) {
    const cleanName = cleanPlayerKey;
    const currentPlayers = session?.players ?? {};
    const existing = currentPlayers[cleanName];
    if (existing && existing.last_answered_round === currentRound) {
      return;
    }

    const isCorrect = idx === currentQ.correct_index;
    const answeredQuickly = elapsedSec <= 8;
    const nextStreak = isCorrect ? streak + 1 : 0;

    setSelectedChoice(idx);
    setLastAnsweredRoundState(currentRound);
    setStreak(nextStreak);
    setBestStreak((prev) => Math.max(prev, nextStreak));
    setFastAnswerBadge(isCorrect && answeredQuickly);

    const pointsAward = isCorrect ? (answeredQuickly || nextStreak >= 3 ? 2 : 1) : 0;

    const nextPlayers = {
      ...currentPlayers,
      [cleanName]: {
        name: cleanName,
        score: (existing?.score ?? 0) + pointsAward,
        last_answered_round: currentRound,
      },
    };

    const db = getFirebaseDb();
    await setDoc(doc(db, "quiz_sessions", tableId), {
      id: tableId,
      table_id: tableId,
      round: currentRound,
      question_index: session?.question_index ?? 0,
      players: nextPlayers,
      updated_at: new Date().toISOString(),
    });
  }

  async function nextQuestion() {
    setSelectedChoice(null);
    setLastAnsweredRoundState(null);
    setFastAnswerBadge(false);
    setRoundStartMs(Date.now());

    const db = getFirebaseDb();
    const baseSession = session ?? {
      id: tableId,
      table_id: tableId,
      round: 1,
      question_index: 0,
      players: {},
      updated_at: new Date().toISOString(),
    };
    await setDoc(doc(db, "quiz_sessions", tableId), {
      ...baseSession,
      round: baseSession.round + 1,
      question_index: (baseSession.question_index + 1) % COFFEE_QUIZ_QUESTIONS.length,
      updated_at: new Date().toISOString(),
    });
  }

  async function resetGame() {
    setSelectedChoice(null);
    setLastAnsweredRoundState(null);
    setFastAnswerBadge(false);
    setStreak(0);
    setRoundStartMs(Date.now());

    const db = getFirebaseDb();
    await setDoc(doc(db, "quiz_sessions", tableId), {
      id: tableId,
      table_id: tableId,
      round: 1,
      question_index: Math.floor(Math.random() * COFFEE_QUIZ_QUESTIONS.length),
      players: {},
      updated_at: new Date().toISOString(),
    });
  }

  const factText =
    lang === "hi"
      ? currentQ.fact_hi || currentQ.fact
      : currentQ.fact || currentQ.fact_hi;

  return (
    <div className="w-full grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: Interactive 4-Choice Cafe Trivia Arena (Obsidian Jewel Box contrast inside Silk Ivory storefront) */}
      <div className="xl:col-span-7 rounded-3xl bg-[#0B0D11] text-[#F8FAFC] p-5 sm:p-7 border border-white/10 space-y-5 shadow-xl">
        {/* Arena Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="mono-label px-2.5 py-1 rounded-full bg-[#EA580C]/20 text-[#FB923C] border border-[#EA580C]/30">
                {currentQ.category || "CAFE TRIVIA"}
              </span>
              <span className="mono-label text-[#D4A373]">
                {tableLabel} · ROUND {currentRound} · Q{currentQIndex + 1}/
                {COFFEE_QUIZ_QUESTIONS.length}
              </span>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                {copy.coffeeQuiz}
              </h2>
              <SectionInfoButton
                title="Live Table Cafe Trivia"
                description="4-choice cafe & foodie quiz synced live for everyone at your table."
                steps={[
                  "Pick an option within 8 seconds (or keep a 3x streak!) to score +2 bonus points.",
                  "Everyone at your table can enter their name and compete live on the scoreboard.",
                  "Read the Barista Fun Fact after each question and hit Next Question to keep playing.",
                ]}
                theme="dark"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {streak > 0 && (
              <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] text-white text-xs font-bold shadow-sm">
                <Flame className="w-3.5 h-3.5" strokeWidth={2.25} />
                {streak}x Streak
              </span>
            )}
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#141821] border border-white/10 text-xs font-mono text-[#F8FAFC]">
              <Timer className="w-3.5 h-3.5 text-[#FB923C]" strokeWidth={2} />
              {isRevealed ? "DONE" : `${timeLeftSec}s`}
            </div>
          </div>
        </div>

        {/* Countdown Progress Bar */}
        <div className="space-y-1">
          <div className="h-2 w-full rounded-full bg-[#141821] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isRevealed
                  ? "bg-[#10B981]"
                  : timeLeftSec <= 5
                  ? "bg-[#EF4444]"
                  : "bg-[#EA580C]"
              }`}
              style={{ width: `${timerPct}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-[#94A3B8]">
            <span>Fast answer (&le;8s) = +2 pts bonus</span>
            <span>Best streak: {bestStreak}x</span>
          </div>
        </div>

        {/* Question Card */}
        <div className="rounded-2xl bg-[#141821] border border-white/10 p-5 space-y-4">
          <p className="text-lg sm:text-xl font-bold leading-snug text-[#F8FAFC]">
            {lang === "hi" ? currentQ.question_hi : currentQ.question}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {currentQ.options.map((opt, idx) => {
              const isCorrect = idx === currentQ.correct_index;
              const picked = selectedChoice === idx;

              return (
                <button
                  key={opt}
                  type="button"
                  disabled={isRevealed}
                  onClick={() => submitAnswer(idx)}
                  className={`min-h-[54px] rounded-2xl px-4 py-3 text-left text-sm font-semibold transition cursor-pointer flex items-center gap-3 border ${
                    isRevealed && isCorrect
                      ? "bg-[#10B981] border-[#10B981] text-white shadow-md shadow-[#10B981]/25"
                      : isRevealed && picked && !isCorrect
                      ? "bg-[#EF4444] border-[#EF4444] text-white"
                      : "bg-[#1C2230] hover:bg-[#232A3B] border-white/10 hover:border-[#EA580C] text-[#F8FAFC]"
                  } disabled:cursor-default`}
                >
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                      isRevealed && isCorrect
                        ? "bg-white/25 text-white"
                        : isRevealed && picked && !isCorrect
                        ? "bg-white/20 text-white"
                        : "bg-[#0B0D11] text-[#FB923C] border border-white/10"
                    }`}
                  >
                    {CHOICE_LETTERS[idx] ?? idx + 1}
                  </span>
                  <span className="flex-1 leading-snug">{opt}</span>
                  {isRevealed && isCorrect && (
                    <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                  )}
                  {isRevealed && picked && !isCorrect && (
                    <XCircle className="w-4 h-4 shrink-0" strokeWidth={2.2} />
                  )}
                </button>
              );
            })}
          </div>

          {isRevealed && (
            <div className="space-y-3 pt-1 animate-fade-in">
              {fastAnswerBadge && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EA580C]/20 border border-[#EA580C]/40 text-xs font-bold text-[#FB923C]">
                  <Zap className="w-3.5 h-3.5" strokeWidth={2.2} />
                  Lightning Answer! +2 Bonus Points
                </div>
              )}

              {factText && (
                <div className="rounded-xl bg-[#0B0D11] border border-white/10 p-3.5 flex items-start gap-2.5 text-xs text-[#CBD5E1] leading-relaxed">
                  <Lightbulb
                    className="w-4 h-4 text-[#D4A373] shrink-0 mt-0.5"
                    strokeWidth={2}
                  />
                  <div>
                    <span className="font-bold text-[#D4A373] mr-1">
                      Barista Fact:
                    </span>
                    <span>{factText}</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={nextQuestion}
                className="btn-modern w-full min-h-[48px] rounded-full bg-gradient-to-r from-[#EA580C] to-[#F97316] hover:from-[#C2410C] hover:to-[#EA580C] text-white text-sm font-bold cursor-pointer shadow-md shadow-[#EA580C]/25"
              >
                Next Question →
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right: Live Multiplayer Table Scoreboard & Controls */}
      <div className="xl:col-span-5 space-y-5">
        <div className="rounded-3xl bg-[#0B0D11] text-[#F8FAFC] p-5 sm:p-6 border border-white/10 space-y-4 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-[#EA580C]/15 text-[#FB923C] flex items-center justify-center">
                <Trophy className="w-4 h-4" strokeWidth={2} />
              </div>
              <div>
                <h3 className="text-base font-bold">Live Table Leaderboard</h3>
                <p className="text-[11px] text-[#94A3B8]">
                  Real-time scoreboard for {tableLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={resetGame}
              title="Reset table quiz scores"
              className="min-h-[34px] px-3 rounded-full bg-[#141821] hover:bg-[#1C2230] border border-white/10 text-[11px] font-semibold text-[#CBD5E1] flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Game
            </button>
          </div>

          {/* Player Name Input */}
          <div className="space-y-1.5">
            <label className="mono-label text-[#94A3B8] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#EA580C]" />
              Playing As
            </label>
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={20}
              aria-label="Your quiz player name"
              className="min-h-[42px] w-full rounded-xl bg-[#141821] border border-white/15 px-3.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]"
            />
          </div>

          {/* Leaderboard List */}
          {players.length === 0 ? (
            <div className="rounded-2xl bg-[#141821] border border-white/10 p-5 text-center space-y-1.5">
              <Award className="w-7 h-7 text-[#EA580C] mx-auto" strokeWidth={1.75} />
              <p className="text-sm font-semibold text-[#F8FAFC]">
                Be the First on {tableLabel}!
              </p>
              <p className="text-xs text-[#94A3B8]">
                Pick an answer on the left to claim #1 on the live table scoreboard.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {players.slice(0, 6).map((p, idx) => {
                const medal =
                  idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
                const barWidth = Math.max(8, Math.round((p.score / topScore) * 100));
                const answeredNow = p.last_answered_round === currentRound;
                const isSelf = p.name === cleanPlayerKey;

                return (
                  <div
                    key={p.name}
                    className={`rounded-2xl p-3 border transition ${
                      isSelf
                        ? "bg-[#1C2230] border-[#EA580C]/50"
                        : "bg-[#141821] border-white/10"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm">{medal}</span>
                        <span className="text-sm font-bold truncate text-[#F8FAFC]">
                          {p.name}
                        </span>
                        {isSelf && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#EA580C]/20 text-[#FB923C]">
                            YOU
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {answeredNow && (
                          <span className="text-[10px] font-semibold text-[#34D399]">
                            ✓ Done
                          </span>
                        )}
                        <span className="text-base font-extrabold tabular-nums text-[#FB923C]">
                          {p.score} pts
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#0B0D11] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          idx === 0 ? "bg-[#EA580C]" : "bg-[#10B981]"
                        }`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="rounded-2xl bg-[#141821] border border-white/10 p-3.5 flex items-center gap-2.5 text-xs text-[#94A3B8]">
            <Sparkles className="w-4 h-4 text-[#D4A373] shrink-0" strokeWidth={1.75} />
            <span>{copy.topScorerTreat}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
