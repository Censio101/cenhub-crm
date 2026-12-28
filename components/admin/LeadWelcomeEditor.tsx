"use client"

import { useState, type ReactNode } from "react"
import { EditorContent, useEditor, useEditorState } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import {
  BoldIcon,
  HeadingIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  Redo2Icon,
  UnderlineIcon,
  Undo2Icon,
} from "lucide-react"

import { useLanguage } from "@/components/i18n/LanguageProvider"
import { Button } from "@/components/ui/button"
import {
  safeWelcomeHref,
  WELCOME_FIELDS,
  type WelcomeField,
  type WelcomeNode,
} from "@/lib/email/lead-welcome-email"
import type { MessageKey } from "@/lib/i18n"
import { cn } from "cn"

const FIELD_LABELS: Record<WelcomeField, MessageKey> = {
  fornavn: "welcomeEmailFieldFirstName",
  navn: "welcomeEmailFieldFullName",
  service: "welcomeEmailFieldService",
  virksomhed: "welcomeEmailFieldCompany",
}

/** "firma.dk" and "info@firma.dk" are what people type; an email needs the full address. */
function linkAddress(value: string): string | null {
  const text = value.trim()
  if (!text) return null
  if (/^(https?|mailto|tel):/i.test(text)) return safeWelcomeHref(text)
  return safeWelcomeHref(/^[^\s/]+@[^\s/]+$/.test(text) ? `mailto:${text}` : `https://${text}`)
}

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      // Keeps the selection in the text while a button is pressed.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex size-9 items-center justify-center rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:outline-none disabled:opacity-35 [&_svg]:size-4",
        active ? "bg-primary/12 text-primary" : "text-foreground hover:bg-[#f3ebe3]"
      )}
    >
      {children}
    </button>
  )
}

/**
 * Formatted text for the welcome email. Only offers the formats the email can show. `onInsertField`
 * may take a field for another input (the subject); it returns true when it did.
 */
export function LeadWelcomeEditor({
  initial,
  onChange,
  onInsertField,
}: {
  initial: WelcomeNode
  onChange: (body: unknown) => void
  onInsertField: (token: string) => boolean
}) {
  const { t } = useLanguage()
  const [link, setLink] = useState<string | null>(null)
  const editor = useEditor({
    // This component is only loaded in the browser (see AdminClientEmailSettingsPanel).
    immediatelyRender: true,
    extensions: [
      StarterKit.configure({
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        trailingNode: false,
        heading: { levels: [2] },
        link: { openOnClick: false, defaultProtocol: "https" },
      }),
    ],
    content: initial,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": t("welcomeEmailMessage"),
        class: "welcome-editor min-h-72 px-4 py-3.5 text-[15px] leading-relaxed outline-none",
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.getJSON()),
  })
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      heading: current.isActive("heading"),
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      underline: current.isActive("underline"),
      link: current.isActive("link"),
      bullets: current.isActive("bulletList"),
      numbers: current.isActive("orderedList"),
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  })

  const run = () => editor.chain().focus()
  const address = link === null ? null : linkAddress(link)

  function applyLink() {
    if (!address) return
    const chain = editor.chain().focus().extendMarkRange("link")
    if (editor.state.selection.empty && !editor.isActive("link")) {
      chain
        .insertContent({
          type: "text",
          text: link!.trim(),
          marks: [{ type: "link", attrs: { href: address } }],
        })
        // What is typed next is normal text again.
        .unsetMark("link")
        .run()
    } else {
      chain.setLink({ href: address }).run()
    }
    setLink(null)
  }

  return (
    <div className="overflow-hidden rounded-xl border border-[#d3c3b2] bg-white focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
      <div
        role="toolbar"
        aria-label={t("welcomeEmailToolbar")}
        className="flex flex-wrap items-center gap-0.5 border-b border-[#e8e0d8] bg-[#faf8f6] p-1.5"
      >
        <ToolButton label={t("welcomeEmailHeading")} active={state.heading} onClick={() => run().toggleHeading({ level: 2 }).run()}>
          <HeadingIcon />
        </ToolButton>
        <ToolButton label={t("welcomeEmailBold")} active={state.bold} onClick={() => run().toggleBold().run()}>
          <BoldIcon />
        </ToolButton>
        <ToolButton label={t("welcomeEmailItalic")} active={state.italic} onClick={() => run().toggleItalic().run()}>
          <ItalicIcon />
        </ToolButton>
        <ToolButton label={t("welcomeEmailUnderline")} active={state.underline} onClick={() => run().toggleUnderline().run()}>
          <UnderlineIcon />
        </ToolButton>
        <ToolButton
          label={t("welcomeEmailLink")}
          active={state.link || link !== null}
          onClick={() =>
            setLink(link === null ? ((editor.getAttributes("link").href as string | undefined) ?? "") : null)
          }
        >
          <LinkIcon />
        </ToolButton>
        <ToolButton label={t("welcomeEmailBullets")} active={state.bullets} onClick={() => run().toggleBulletList().run()}>
          <ListIcon />
        </ToolButton>
        <ToolButton label={t("welcomeEmailNumbers")} active={state.numbers} onClick={() => run().toggleOrderedList().run()}>
          <ListOrderedIcon />
        </ToolButton>
        <span className="mx-1 h-5 w-px bg-[#e0d5c9]" aria-hidden="true" />
        <ToolButton label={t("welcomeEmailUndo")} disabled={!state.canUndo} onClick={() => run().undo().run()}>
          <Undo2Icon />
        </ToolButton>
        <ToolButton label={t("welcomeEmailRedo")} disabled={!state.canRedo} onClick={() => run().redo().run()}>
          <Redo2Icon />
        </ToolButton>
      </div>

      {link !== null ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-[#e8e0d8] px-3 py-2">
          <input
            autoFocus
            value={link}
            aria-label={t("welcomeEmailLinkAddress")}
            placeholder="https://firma.dk"
            onChange={(event) => setLink(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                applyLink()
              } else if (event.key === "Escape") {
                setLink(null)
                editor.commands.focus()
              }
            }}
            className="h-9 min-w-40 flex-1 rounded-lg border border-[#d3c3b2] px-3 text-sm outline-none focus:border-primary"
          />
          <Button type="button" size="sm" disabled={!address} onClick={applyLink}>
            {t("welcomeEmailLinkApply")}
          </Button>
          {state.link ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                run().extendMarkRange("link").unsetLink().run()
                setLink(null)
              }}
            >
              {t("welcomeEmailLinkRemove")}
            </Button>
          ) : null}
        </div>
      ) : null}

      <EditorContent editor={editor} />

      <div className="flex flex-wrap items-center gap-1.5 border-t border-[#e8e0d8] bg-[#faf8f6] px-3 py-2">
        <span className="mr-1 text-xs text-muted-foreground">{t("welcomeEmailInsertField")}</span>
        {WELCOME_FIELDS.map((field) => (
          <button
            key={field}
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              const token = `{${field}}`
              if (!onInsertField(token)) run().insertContent(token).run()
            }}
            className="rounded-full border border-[#d3c3b2] bg-white px-2.5 py-1 text-xs font-medium transition-colors hover:border-primary/45 hover:text-primary focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:outline-none"
          >
            {t(FIELD_LABELS[field])}
          </button>
        ))}
      </div>
    </div>
  )
}
