"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Eraser,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { sanitizeHtml, sanitizedText } from "@/lib/sanitize-html";
import { cn } from "@/lib/utils";

interface DocumentEditorProps {
  id?: string;
  value?: string;
  onChange: (html: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

interface ToolButtonProps {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}

function ToolButton({ label, onClick, children, disabled }: ToolButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-8 text-fog hover:text-moonlight"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      aria-label={label}
      title={label}
      disabled={disabled}
    >
      {children}
    </Button>
  );
}

function plainTextToHtml(value: string): string {
  return sanitizeHtml(value).replace(/\r?\n/g, "<br />");
}

export function DocumentEditor({
  id,
  value,
  onChange,
  onBlur,
  placeholder = "متن مکاتبه را وارد کنید...",
  disabled = false,
  ariaLabel = "متن مکاتبه",
  className,
}: DocumentEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);
  const [empty, setEmpty] = useState(() => !sanitizedText(value));

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || document.activeElement === editor) return;
    const next = sanitizeHtml(value);
    if (editor.innerHTML !== next) {
      editor.innerHTML = next;
    }
    setEmpty(!sanitizedText(next));
  }, [value]);

  const emitChange = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const html = editor.innerHTML;
    const isEmpty = !sanitizedText(html);
    setEmpty(isEmpty);
    onChange(isEmpty ? "" : html);
  };

  const run = (command: string, argument?: string) => {
    if (disabled) return;
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(command, false, argument);
    emitChange();
  };

  const setBlock = (tag: string) => {
    run("formatBlock", tag);
  };

  const insertLink = () => {
    const url = window.prompt("نشانی پیوند (http یا mailto) را وارد کنید:", "https://");
    if (url === null) return;
    const trimmed = url.trim();
    if (!trimmed) {
      run("unlink");
      return;
    }
    if (!/^(https?:|mailto:)/i.test(trimmed)) {
      toast.error("نشانی پیوند باید با http، https یا mailto شروع شود.");
      return;
    }
    run("createLink", trimmed);
  };

  const clearFormatting = () => {
    run("removeFormat");
    setBlock("p");
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    event.preventDefault();
    const html = event.clipboardData.getData("text/html");
    const text = event.clipboardData.getData("text/plain");
    const safe = html ? sanitizeHtml(html) : plainTextToHtml(text);
    document.execCommand("insertHTML", false, safe);
    emitChange();
  };

  const handleInput = () => {
    if (composingRef.current) return;
    emitChange();
  };

  const handleBlur = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const safe = sanitizeHtml(editor.innerHTML);
    if (editor.innerHTML !== safe) {
      editor.innerHTML = safe;
      emitChange();
    }
    onBlur?.();
  };

  return (
    <div className={cn("space-y-2", className)}>
      <div
        role="toolbar"
        aria-label="ابزارهای قالب‌بندی متن"
        className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 rounded-lg border border-steel-border/50 bg-[#05060f]/90 p-1 backdrop-blur"
        dir="rtl"
      >
        <ToolButton label="واگرد" onClick={() => run("undo")} disabled={disabled}>
          <Undo2 className="size-4" aria-hidden="true" />
        </ToolButton>
        <ToolButton label="ازنو" onClick={() => run("redo")} disabled={disabled}>
          <Redo2 className="size-4" aria-hidden="true" />
        </ToolButton>

        <span className="mx-1 h-5 w-px bg-steel-border/50" aria-hidden="true" />

        <ToolButton label="درشت" onClick={() => run("bold")} disabled={disabled}>
          <Bold className="size-4" aria-hidden="true" />
        </ToolButton>
        <ToolButton label="ایتالیک" onClick={() => run("italic")} disabled={disabled}>
          <Italic className="size-4" aria-hidden="true" />
        </ToolButton>
        <ToolButton label="زیرخط" onClick={() => run("underline")} disabled={disabled}>
          <Underline className="size-4" aria-hidden="true" />
        </ToolButton>
        <ToolButton label="خط‌خورده" onClick={() => run("strikeThrough")} disabled={disabled}>
          <Strikethrough className="size-4" aria-hidden="true" />
        </ToolButton>

        <span className="mx-1 h-5 w-px bg-steel-border/50" aria-hidden="true" />

        <ToolButton label="سرتیتر ۲" onClick={() => setBlock("<h2>")} disabled={disabled}>
          <Heading2 className="size-4" aria-hidden="true" />
        </ToolButton>
        <ToolButton label="سرتیتر ۳" onClick={() => setBlock("<h3>")} disabled={disabled}>
          <Heading3 className="size-4" aria-hidden="true" />
        </ToolButton>
        <ToolButton label="نقل‌قول" onClick={() => setBlock("<blockquote>")} disabled={disabled}>
          <Quote className="size-4" aria-hidden="true" />
        </ToolButton>

        <span className="mx-1 h-5 w-px bg-steel-border/50" aria-hidden="true" />

        <ToolButton label="فهرست نشانه‌دار" onClick={() => run("insertUnorderedList")} disabled={disabled}>
          <List className="size-4" aria-hidden="true" />
        </ToolButton>
        <ToolButton label="فهرست شماره‌دار" onClick={() => run("insertOrderedList")} disabled={disabled}>
          <ListOrdered className="size-4" aria-hidden="true" />
        </ToolButton>

        <span className="mx-1 h-5 w-px bg-steel-border/50" aria-hidden="true" />

        <ToolButton label="چینش راست" onClick={() => run("justifyRight")} disabled={disabled}>
          <AlignRight className="size-4" aria-hidden="true" />
        </ToolButton>
        <ToolButton label="چینش وسط" onClick={() => run("justifyCenter")} disabled={disabled}>
          <AlignCenter className="size-4" aria-hidden="true" />
        </ToolButton>
        <ToolButton label="چینش چپ" onClick={() => run("justifyLeft")} disabled={disabled}>
          <AlignLeft className="size-4" aria-hidden="true" />
        </ToolButton>

        <span className="mx-1 h-5 w-px bg-steel-border/50" aria-hidden="true" />

        <ToolButton label="افزودن پیوند" onClick={insertLink} disabled={disabled}>
          <Link2 className="size-4" aria-hidden="true" />
        </ToolButton>
        <ToolButton label="حذف قالب‌بندی" onClick={clearFormatting} disabled={disabled}>
          <Eraser className="size-4" aria-hidden="true" />
        </ToolButton>
      </div>

      <div className="relative">
        <div
          id={id}
          ref={editorRef}
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          aria-disabled={disabled}
          contentEditable={!disabled}
          suppressContentEditableWarning
          dir="rtl"
          tabIndex={disabled ? -1 : 0}
          className={cn(
            "min-h-56 w-full break-words rounded-lg border border-steel-border/60 bg-white/[0.02] px-4 py-3 text-body leading-8 text-moonlight outline-none transition",
            "hover:border-frost-link/20 focus:border-ring focus:ring-3 focus:ring-ring/50",
            "[&_p]:mb-3 [&_p:last-child]:mb-0",
            "[&_h2]:mb-3 [&_h2]:mt-5 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-glacier [&_h2:first-child]:mt-0",
            "[&_h3]:mb-2 [&_h3]:mt-4 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-glacier [&_h3:first-child]:mt-0",
            "[&_ul]:mb-3 [&_ul]:list-disc [&_ul]:ps-6",
            "[&_ol]:mb-3 [&_ol]:list-decimal [&_ol]:ps-6",
            "[&_li]:mb-1 [&_li]:ps-1",
            "[&_strong]:font-semibold [&_strong]:text-glacier",
            "[&_u]:underline [&_u]:underline-offset-4",
            "[&_s]:line-through [&_s]:opacity-70",
            "[&_blockquote]:my-3 [&_blockquote]:border-s-2 [&_blockquote]:border-electric-iris/40 [&_blockquote]:ps-4 [&_blockquote]:text-fog",
            "[&_a]:text-frost-link [&_a]:underline [&_a]:underline-offset-4 [&_a:hover]:text-glacier",
            disabled && "cursor-not-allowed opacity-60",
          )}
          onInput={handleInput}
          onBlur={handleBlur}
          onPaste={handlePaste}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
            emitChange();
          }}
        />
        {empty && (
          <span className="pointer-events-none absolute inset-0 px-4 py-3 text-body leading-8 text-fog/55">
            {placeholder}
          </span>
        )}
      </div>

      <p className="text-caption text-fog/55">
        می‌توانید متن را قالب‌بندی کنید؛ قالب‌بندی ناامن هنگام ذخیره حذف می‌شود.
      </p>
    </div>
  );
}
