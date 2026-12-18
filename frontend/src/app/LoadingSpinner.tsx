import React from "react";

export interface LoadingSpinnerProps {
  size?: "sm" | "md" | "lg";
  text?: string;
}

export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  size = "md",
  text,
}) => {
  const sizeClasses = {
    sm: "h-4 w-4 border-2",
    md: "h-8 w-8 border-4",
    lg: "h-12 w-12 border-4",
  };

  return (
    <div className="inline-flex items-center gap-3">
      <div
        className={`animate-spin rounded-full border-blue-600 border-t-transparent ${sizeClasses[size]}`}
        role="status"
        aria-hidden="true"
      >
        <span className="sr-only">{text || "Loading..."}</span>
      </div>
      {text && (
        <span className="text-sm text-gray-700 dark:text-gray-300">
          {text}
        </span>
      )}
    </div>
  );
};

export default LoadingSpinner;
