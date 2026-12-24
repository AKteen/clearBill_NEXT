"use client";

// Adapted from File Upload Dropzone on 21st.dev:
// https://21st.dev/@emiralbayrak038/components/file-upload-dropzone

import { motion, useReducedMotion } from "framer-motion";
import { FileImage, FileText, UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";

const FILE_HINT = "PDF, PNG, or JPG";

function fileIcon(name) {
  return /\.(png|jpe?g)$/i.test(name || "") ? FileImage : FileText;
}

export function FileTile({ name, className }) {
  const Icon = fileIcon(name);
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent", className)}>
      <Icon className="size-4" aria-hidden />
    </span>
  );
}

export function UploadZone({ onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="group mx-auto my-auto flex w-full max-w-lg flex-col items-center rounded-3xl bg-surface px-6 py-12 text-center transition-colors hover:bg-raised disabled:cursor-not-allowed"
    >
      <span className="grid size-14 place-items-center rounded-2xl bg-accent/15 text-accent transition-transform duration-200 group-hover:-translate-y-1">
        <UploadCloud className="size-7" aria-hidden />
      </span>
      <span className="mt-5 text-xl font-bold tracking-tight">Upload an invoice to get started</span>
      <span className="mt-1.5 text-sm text-muted">
        Drop a file here or <span className="font-semibold text-accent group-hover:underline">browse</span> · {FILE_HINT}
      </span>
    </button>
  );
}

export function DropOverlay() {
  const still = useReducedMotion();
  return (
    <div className="pointer-events-none fixed inset-0 z-50 bg-ink/85 p-6 backdrop-blur-sm">
      <div className="flex h-full flex-col items-center justify-center rounded-3xl bg-accent/10 text-center">
        <motion.span
          animate={still ? undefined : { y: [0, -8, 0] }}
          transition={{ duration: 1, repeat: Infinity, ease: "easeInOut" }}
          className="grid size-16 place-items-center rounded-2xl bg-accent text-ink"
        >
          <UploadCloud className="size-8" aria-hidden />
        </motion.span>
        <p className="mt-6 text-[28px] font-bold tracking-tight">Drop an invoice</p>
        <p className="mt-1 text-[15px] text-muted">Release to upload · {FILE_HINT}</p>
      </div>
    </div>
  );
}

/** One file with live upload progress, then a moving bar while the audit runs. */
export function FileProgress({ name, progress, auditing }) {
  const still = useReducedMotion();
  const percent = auditing ? 100 : Math.round(progress);
  const label = auditing ? "Auditing invoice" : "Uploading";
  return (
    <div className="flex w-full max-w-md items-center gap-3 rounded-2xl bg-surface p-3">
      <FileTile name={name} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-3">
          <p className="truncate text-sm font-medium" title={name}>{name}</p>
          <span className="shrink-0 text-xs tabular-nums text-muted">{auditing ? "Auditing" : `${percent}%`}</span>
        </div>
        <div
          role="progressbar"
          aria-label={`${label}: ${name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={auditing ? undefined : percent}
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised"
        >
          <motion.div
            className="relative h-full overflow-hidden rounded-full bg-accent"
            initial={false}
            animate={{ width: `${percent}%` }}
            transition={{ duration: still ? 0 : 0.25, ease: "easeOut" }}
          >
            {!still && (
              <motion.span
                className="absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-white/60 to-transparent"
                animate={{ x: ["-6rem", "26rem"] }}
                transition={{ duration: 1.4, repeat: Infinity, ease: "linear" }}
              />
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
}
