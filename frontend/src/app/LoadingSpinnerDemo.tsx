import React from "react";

export interface LoadingSpinnerProps {
  size?: "sm" | "md" | "lg";
  text?: string;
}

export function LoadingSpinner({
  size = "md",
  text,
}: LoadingSpinnerProps) {
  let sizeClasses = "w-8 h-8 border-4";

  if (size === "sm") {
    sizeClasses = "w-4 h-4 border-2";
  } else if (size === "lg") {
    sizeClasses = "w-12 h-12 border-4";
  }

  return (
    <div
      role="status"
      className="inline-flex items-center gap-3 text-slate-700 dark:text-slate-200"
    >
      <div
        aria-hidden="true"
        className={`animate-spin rounded-full border-blue-600 border-t-transparent ${sizeClasses}`}
      />
      <span className="sr-only">{text || "Loading..."}</span>
      {text && <span className="text-sm font-medium">{text}</span>}
    </div>
  );
}

export default LoadingSpinner;
