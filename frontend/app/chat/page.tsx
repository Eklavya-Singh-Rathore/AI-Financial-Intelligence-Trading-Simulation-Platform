"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Send, Trash2 } from "lucide-react";
import type { PhrasingContent, Root } from "mdast";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import clsx from "clsx";
import { ContextChips } from "@/components/chat/ContextChips";
import { Button, EmptyState, Input } from "@/components/ui";
import { api, type ChatMessage } from "@/lib/api";

function ResearchReply({ message }: { message: ChatMessage }) {
  const citationId = (number: number) => `source-${message.id}-${number}`;
  const citations = new Set(message.context?.citations?.map((item) => item.n));

  // Convert citation markers in prose to links, preserving Markdown links and code.
  function linkCitations() {
    return (tree: Root) => {
      function visit(node: Root | Root["children"][number] | PhrasingContent) {
        if (node.type === "link" || node.type === "linkReference" || !("children" in node)) return;
        if (node.type === "paragraph" || node.type === "heading" || node.type === "emphasis" || node.type === "strong") {
          node.children = node.children.flatMap((child): PhrasingContent[] => {
            if (child.type !== "text") {
              visit(child);
              return [child];
            }
            const parts: PhrasingContent[] = [];
            let position = 0;
            for (const match of child.value.matchAll(/\[(\d+)\]/g)) {
              const number = Number(match[1]);
              if (!citations.has(number)) continue;
              parts.push({ type: "text", value: child.value.slice(position, match.index) });
              parts.push({ type: "link", url: `#${citationId(number)}`, children: [{ type: "text", value: match[0] }] });
              position = match.index + match[0].length;
            }
            if (!position) return [child];
            parts.push({ type: "text", value: child.value.slice(position) });
            return parts;
          });
        } else {
          node.children.forEach(visit);
        }
      }
      visit(tree);
    };
  }

  return (
    <div className="wrap-anywhere [&_a]:underline [&_a]:underline-offset-3 [&_li]:my-0.5 [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5">
      <ReactMarkdown remarkPlugins={citations.size ? [linkCitations] : []}>{message.content}</ReactMarkdown>
      <ContextChips ctx={message.context} citationId={citationId} />
    </div>
  );
}

export default function ChatPage() {
  const qc = useQueryClient();
  const [active, setActive] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const bottom = useRef<HTMLDivElement>(null);

  const sessions = useQuery({ queryKey: ["chatSessions"], queryFn: api.chatSessions });
  const messages = useQuery({
    queryKey: ["chatMessages", active],
    queryFn: () => api.chatMessages(active!),
    enabled: !!active,
  });

  const createSession = useMutation({
    mutationFn: api.createChat,
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ["chatSessions"] });
      setActive(s.id);
    },
  });
  const deleteSession = useMutation({
    mutationFn: api.deleteChat,
    onSuccess: (_d, id) => {
      qc.invalidateQueries({ queryKey: ["chatSessions"] });
      setDrafts((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      if (active === id) setActive(null);
    },
  });
  const send = useMutation({
    mutationFn: ({ id, content }: { id: string; content: string }) => api.sendChat(id, content),
    onSuccess: (_turn, { id }) => {
      setDrafts((current) => ({ ...current, [id]: "" }));
      qc.invalidateQueries({ queryKey: ["chatMessages", id] });
      qc.invalidateQueries({ queryKey: ["chatSessions"] });
    },
  });
  const draft = active ? drafts[active] ?? "" : "";
  const sendingHere = send.isPending && send.variables.id === active;
  const replyError = send.variables?.id === active ? send.error : null;

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages.data, sendingHere]);

  const submit = () => {
    const content = draft.trim();
    if (!content || !active || send.isPending) return;
    send.mutate({ id: active, content });
  };

  const context = messages.data?.findLast((m) => m.role === "assistant")?.context?.symbols;
  const activeSession = sessions.data?.find((session) => session.id === active);

  return (
    <div className="space-y-5">
      <header className="page-heading">
        <div>
          <h1 className="page-title">Research chat</h1>
          <p className="mt-2 text-sm text-ink-2">Ask about instruments, recent news, or the evidence behind an agent analysis.</p>
        </div>
      </header>
      <div className="grid min-w-0 gap-4 md:min-h-[36rem] md:grid-cols-[15rem_minmax(0,1fr)]">
        <aside aria-label="Conversation history" className="flex max-h-56 w-full min-w-0 flex-col border-y border-line md:max-h-none md:border-y-0 md:border-r md:pr-3">
          <div className="flex items-center justify-between gap-2 border-b border-line p-3">
          <h2 className="text-sm font-semibold">Conversations</h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => createSession.mutate()}
            disabled={createSession.isPending}
          >
            <Plus size={14} /> New chat
          </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {(sessions.error || createSession.error || deleteSession.error) && (
              <p role="alert" className="p-3 text-xs text-loss">
                {(sessions.error ?? createSession.error ?? deleteSession.error)?.message}
              </p>
            )}
            {sessions.data?.map((s) => (
              <div
                key={s.id}
                className={clsx(
                  "flex min-w-0 items-center justify-between border-b border-line text-sm",
                  active === s.id ? "bg-accent/10 text-accent" : "text-ink-2 hover:bg-surface-2",
                )}
              >
                <button type="button" aria-pressed={active === s.id} className="min-w-0 flex-1 truncate px-3 py-3 text-left"
                  onClick={() => setActive(s.id)}>{s.title}</button>
                <button
                  type="button"
                  aria-label={`Delete chat: ${s.title}`}
                  onClick={() => deleteSession.mutate(s.id)}
                  disabled={deleteSession.isPending || (send.isPending && send.variables.id === s.id)}
                  className="grid size-9 shrink-0 place-items-center text-ink-3 hover:text-loss disabled:opacity-40"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        </aside>

        <section aria-label="Conversation" className="flex min-h-[24rem] min-w-0 flex-col border-y border-line md:h-[max(36rem,calc(100dvh-15rem))]">
          {!active ? (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState
                title="Start a conversation"
                description="Ask about any instrument, recent news, or a past agent analysis."
              />
            </div>
          ) : (
            <>
              <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
                <h2 className="text-sm font-semibold">{activeSession?.title ?? "Conversation"}</h2>
                {!!context?.length && <p className="text-xs text-ink-2">Latest reply used {context.join(", ")}</p>}
              </header>
              <div className="min-h-0 flex-1 divide-y divide-line overflow-y-auto px-4 sm:px-6">
                {messages.error && <p role="alert" className="text-sm text-loss">{messages.error.message}</p>}
                {messages.data?.map((m) => (
                  <article key={m.id} className="grid gap-2 py-4 sm:grid-cols-[5rem_minmax(0,1fr)] sm:gap-4">
                    <h3 className="text-xs font-semibold text-ink-2">{m.role === "assistant" ? "FinIntel" : "You"}</h3>
                    <div className="max-w-[70ch] wrap-anywhere text-sm leading-relaxed text-ink">
                      {m.role === "assistant" ? <ResearchReply message={m} /> : <p className="whitespace-pre-wrap">{m.content}</p>}
                    </div>
                  </article>
                ))}
                {sendingHere && (
                  <p role="status" className="py-3 text-sm text-ink-3">Preparing a reply…</p>
                )}
                {replyError && <p role="alert" className="py-3 text-sm text-loss">Could not send. {replyError.message}</p>}
                <div ref={bottom} />
              </div>
              <form className="flex gap-2 border-t border-line p-3" onSubmit={(event) => { event.preventDefault(); submit(); }}>
                <Input
                  aria-label="Message"
                  value={draft}
                  onChange={(e) => {
                    const value = e.target.value;
                    setDrafts((current) => ({ ...current, [active]: value }));
                  }}
                  placeholder="Ask about an instrument…"
                  readOnly={sendingHere}
                  className="min-w-0 flex-1"
                />
                <Button
                  type="submit"
                  disabled={send.isPending || !draft.trim()}
                  size="icon"
                  aria-label="Send"
                >
                  <Send size={15} />
                </Button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
