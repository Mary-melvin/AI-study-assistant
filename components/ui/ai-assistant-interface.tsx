"use client";
import type React from "react";
import { useState, useRef } from "react";
import { Mic, ArrowUp, Plus, Code, BookOpen, PenTool, Download } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

// Small types so we don't need "any"
interface SpeechResultEvent {
  results: Array<Array<{ transcript: string }>>;
}
interface SpeechErrorEvent {
  error: string;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
}

// Reads the text out of a PDF file, right in the browser
async function extractPdfText(file: File): Promise<string> {
  try {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.mjs`;
    const data = await file.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data }).promise;
    let text = "";
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      text +=
        content.items
          .map((item) => ("str" in item ? item.str : ""))
          .join(" ") + "\n";
    }
    return text;
  } catch {
    return "(Could not read this PDF's text.)";
  }
}
type ChatMessage = { role: "user" | "assistant"; content: string };
export function AIAssistantInterface() {
  const [inputValue, setInputValue] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [showUploadAnimation, setShowUploadAnimation] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [activeCommandCategory, setActiveCommandCategory] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const commandSuggestions = {
    learn: [
      "Explain MCP (Model Context Protocol)",
      "What is an LLM (Large Language Model)?",
      "What is an API and how does it work?",
      "Explain the client–server model",
      "What is Git and version control?",
    ],
    code: [
      "Create a React component for a todo list",
      "Write a Python function to sort a list",
      "How to implement authentication in Next.js",
      "Explain async/await in JavaScript",
      "Create a CSS animation for a button",
    ],
    write: [
      "Give me 5 MCQs on MCP",
      "Quiz me with 5 MCQs on LLMs",
      "5 MCQs on APIs and the web",
      "Test me: 5 MCQs on Git & GitHub",
      "5 MCQs on general IT basics",
    ],
  };

  const sendToAI = async (displayText: string, contentToSend: string) => {
    if (isLoading) return;
    const historyForApi = [
      ...messages,
      { role: "user" as const, content: contentToSend },
    ];
    setMessages((prev) => [
      ...prev,
      { role: "user" as const, content: displayText },
    ]);
    setIsLoading(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: historyForApi }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        { role: "assistant" as const, content: data.reply ?? data.error },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant" as const,
          content: "Sorry, something went wrong. Please try again.",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendMessage = () => {
    if (!inputValue.trim() || isLoading) return;
    const text = inputValue;
    setInputValue("");
    sendToAI(text, text);
  };

  const handleUploadFile = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setShowUploadAnimation(true);
    const parts: string[] = [];
    const names: string[] = [];
    for (const file of Array.from(files)) {
      const content = file.name.toLowerCase().endsWith(".pdf")
        ? await extractPdfText(file)
        : await file.text();
      parts.push(`File: ${file.name}\n${content}`);
      names.push(file.name);
    }
    setShowUploadAnimation(false);
    e.target.value = "";

    const displayText = `📎 Explain this file: ${names.join(", ")}`;
    const contentToSend = `Please explain the content of the following document, following your normal teaching workflow (Simple English Explanation, Roman Urdu Explanation, Example, Important Points, and 5 MCQs):\n\n${parts.join(
      "\n\n"
    )}`;
    sendToAI(displayText, contentToSend);
  };

  const handleMicClick = () => {
    const speechWindow = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRecognition =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert("Voice input isn't supported in this browser. Please use Chrome.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event: SpeechResultEvent) => {
      const transcript = event.results[0][0].transcript;
      setInputValue((prev) => (prev ? prev + " " : "") + transcript);
    };
    recognition.onerror = (event: SpeechErrorEvent) => {
      setIsListening(false);
     if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        alert(`Microphone problem: "${event.error}". If it says "service-not-allowed", your browser doesn't support voice — use Chrome. If "not-allowed", allow the mic in Windows + browser settings.`);
      } else if (event.error === "no-speech") {
        alert("I didn't catch anything — click the mic and speak clearly.");
      } else if (event.error === "network") {
        alert("Voice typing needs an internet connection. Please check your connection and try again.");
      }
    };
    recognition.onend = () => setIsListening(false);

    recognition.start();
  };

  const handleCommandSelect = (command: string) => {
    setInputValue(command);
    setActiveCommandCategory(null);
    if (inputRef.current) {
      inputRef.current.focus();
    }
  };

  const handleDownload = (content: string) => {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "it-tutor-notes.txt";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-linear-to-b from-blue-50 via-white to-blue-50 p-6">
      <div className="w-full max-w-3xl mx-auto flex flex-col items-center">
        {/* Logo: teacher */}
        <motion.div
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
          whileHover={{ scale: 1.05, rotate: 3 }}
          className="mb-4 w-24 h-24 rounded-full bg-white/60 backdrop-blur-md border border-white/50 shadow-lg flex items-center justify-center text-5xl"
        >
          👩‍🏫
        </motion.div>

        {/* Brand */}
        <div className="mb-10 text-center">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="flex flex-col items-center"
          >
            <p className="text-lg font-bold tracking-wide text-blue-600 mb-1">
              Your IT Tutor
            </p>
            <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-linear-to-r from-blue-600 to-blue-400 mb-2">
              Learn and grow your knowledge
            </h1>
          </motion.div>
        </div>

        {/* Conversation */}
        {messages.length > 0 && (
          <div className="w-full mb-6 space-y-4">
            {messages.map((message, index) => (
              <div
                key={index}
                className={`flex flex-col ${
                  message.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[80%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap ${
                    message.role === "user"
                      ? "bg-blue-600 text-white"
                      : "bg-gray-100 text-gray-800"
                  }`}
                >
                  {message.content}
                </div>
                {message.role === "assistant" && message.content && (
                  <button
                    onClick={() => handleDownload(message.content)}
                    className="mt-1 flex items-center gap-1 text-xs text-blue-600 hover:text-blue-700"
                  >
                    <Download className="w-3 h-3" />
                    Download notes
                  </button>
                )}
              </div>
            ))}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-gray-100 text-gray-500 rounded-xl px-4 py-3 text-sm">
                  Thinking...
                </div>
              </div>
            )}
          </div>
        )}

        {/* Input area */}
        <div className="w-full bg-white/60 backdrop-blur-md border border-white/50 rounded-xl shadow-lg overflow-hidden mb-4">
          <div className="p-4">
            <input
              ref={inputRef}
              type="text"
              placeholder={isListening ? "Listening… speak now" : "Ask me anything..."}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSendMessage();
              }}
              className="w-full text-gray-700 text-base outline-none placeholder:text-gray-400 bg-transparent"
            />
          </div>

          {/* Mic + Send */}
          <div className="px-4 py-3 flex items-center justify-end gap-2">
            <button
              onClick={handleMicClick}
              className={`p-2 transition-colors ${
                isListening
                  ? "text-red-500 animate-pulse"
                  : "text-gray-400 hover:text-gray-600"
              }`}
            >
              <Mic className="w-5 h-5" />
            </button>
            <button
              onClick={handleSendMessage}
              disabled={!inputValue.trim()}
              className={`w-8 h-8 flex items-center justify-center rounded-full transition-colors ${
                inputValue.trim()
                  ? "bg-blue-600 text-white hover:bg-blue-700"
                  : "bg-gray-100 text-gray-400 cursor-not-allowed"
              }`}
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>

          {/* Upload files */}
          <div className="px-4 py-2 border-t border-gray-100">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              multiple
              className="hidden"
            />
            <button
              onClick={handleUploadFile}
              className="flex items-center gap-2 text-gray-600 text-sm hover:text-gray-900 transition-colors"
            >
              {showUploadAnimation ? (
                <motion.div
                  className="flex space-x-1"
                  initial="hidden"
                  animate="visible"
                  variants={{
                    hidden: {},
                    visible: { transition: { staggerChildren: 0.1 } },
                  }}
                >
                  {[...Array(3)].map((_, i) => (
                    <motion.div
                      key={i}
                      className="w-1.5 h-1.5 bg-blue-600 rounded-full"
                      variants={{
                        hidden: { opacity: 0, y: 5 },
                        visible: {
                          opacity: 1,
                          y: 0,
                          transition: {
                            duration: 0.4,
                            repeat: Infinity,
                            repeatType: "mirror",
                            delay: i * 0.1,
                          },
                        },
                      }}
                    />
                  ))}
                </motion.div>
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>Upload Files</span>
            </button>
          </div>
        </div>

        {/* Command categories */}
        <div className="w-full grid grid-cols-3 gap-4 mb-4">
          <CommandButton
            icon={<BookOpen className="w-5 h-5" />}
            label="Learn"
            isActive={activeCommandCategory === "learn"}
            onClick={() =>
              setActiveCommandCategory(
                activeCommandCategory === "learn" ? null : "learn"
              )
            }
          />
          <CommandButton
            icon={<Code className="w-5 h-5" />}
            label="Code"
            isActive={activeCommandCategory === "code"}
            onClick={() =>
              setActiveCommandCategory(
                activeCommandCategory === "code" ? null : "code"
              )
            }
          />
          <CommandButton
            icon={<PenTool className="w-5 h-5" />}
            label="Write"
            isActive={activeCommandCategory === "write"}
            onClick={() =>
              setActiveCommandCategory(
                activeCommandCategory === "write" ? null : "write"
              )
            }
          />
        </div>

        {/* Command suggestions */}
        <AnimatePresence>
          {activeCommandCategory && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="w-full mb-6 overflow-hidden"
            >
              <div className="bg-white/70 backdrop-blur-md rounded-xl border border-white/50 shadow-lg overflow-hidden">
                <div className="p-3 border-b border-gray-100">
                  <h3 className="text-sm font-medium text-gray-700">
                    {activeCommandCategory === "learn"
                      ? "Learning suggestions"
                      : activeCommandCategory === "code"
                      ? "Coding suggestions"
                      : "Writing suggestions"}
                  </h3>
                </div>
                <ul className="divide-y divide-gray-100">
                  {commandSuggestions[
                    activeCommandCategory as keyof typeof commandSuggestions
                  ].map((suggestion, index) => (
                    <motion.li
                      key={index}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: index * 0.03 }}
                      onClick={() => handleCommandSelect(suggestion)}
                      className="p-3 hover:bg-gray-50 cursor-pointer transition-colors duration-75"
                    >
                      <div className="flex items-center gap-3">
                        {activeCommandCategory === "learn" ? (
                          <BookOpen className="w-4 h-4 text-blue-600" />
                        ) : activeCommandCategory === "code" ? (
                          <Code className="w-4 h-4 text-blue-600" />
                        ) : (
                          <PenTool className="w-4 h-4 text-blue-600" />
                        )}
                        <span className="text-sm text-gray-700">
                          {suggestion}
                        </span>
                      </div>
                    </motion.li>
                  ))}
                </ul>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

interface CommandButtonProps {
  icon: React.ReactNode;
  label: string;
  isActive: boolean;
  onClick: () => void;
}

function CommandButton({ icon, label, isActive, onClick }: CommandButtonProps) {
  return (
    <motion.button
      onClick={onClick}
      whileHover={{ scale: 1.04, y: -3 }}
      whileTap={{ scale: 0.97 }}
      className={`flex flex-col items-center justify-center gap-2 p-4 rounded-xl border backdrop-blur-md transition-all ${
        isActive
          ? "bg-blue-100/70 border-blue-200 shadow-md"
          : "bg-white/50 border-white/60 hover:border-blue-200 shadow-sm"
      }`}
    >
      <div className={`${isActive ? "text-blue-600" : "text-gray-500"}`}>
        {icon}
      </div>
      <span
        className={`text-sm font-medium ${
          isActive ? "text-blue-700" : "text-gray-700"
        }`}
      >
        {label}
      </span>
    </motion.button>
  );
}