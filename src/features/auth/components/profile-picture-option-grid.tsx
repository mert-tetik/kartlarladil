"use client";

import { Check } from "lucide-react";
import {
  PROFILE_PICTURE_COUNT,
  getProfilePictureNameKey,
  ProfilePicture,
} from "@/features/auth/components/profile-picture";
import { useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";

export function ProfilePictureOptionGrid({
  selectedIndex,
  onSelect,
  disabled = false,
  className,
  appearance = "default",
}: {
  selectedIndex: number;
  onSelect: (profilePictureIndex: number) => void;
  disabled?: boolean;
  className?: string;
  appearance?: "default" | "onboarding";
}) {
  const t = useT();

  return (
    <div className={cn("grid grid-cols-3 gap-x-3 gap-y-4", className)}>
      {Array.from({ length: PROFILE_PICTURE_COUNT }, (_, profilePictureIndex) => {
        const selected = selectedIndex === profilePictureIndex;
        const name = t(getProfilePictureNameKey(profilePictureIndex));

        return (
          <button
            key={profilePictureIndex}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(profilePictureIndex)}
            aria-label={name}
            aria-pressed={selected}
            className={cn(
              "group flex min-w-0 flex-col items-center gap-2 rounded-lg py-1 text-center transition-transform duration-200 active:scale-95 disabled:opacity-60",
              selected && "scale-[1.03]",
              appearance === "onboarding" && "text-white",
              appearance === "default" && !selected && "text-foreground-secondary hover:text-foreground",
            )}
          >
            <span
              className={cn(
                "relative block size-20 overflow-hidden rounded-full ring-offset-2 ring-offset-background-card transition-transform duration-300 group-hover:scale-[1.03]",
                selected && (appearance === "onboarding" ? "scale-110 ring-2 ring-white" : "scale-110 ring-2 ring-amber-400"),
              )}
            >
              <ProfilePicture profilePictureIndex={profilePictureIndex} alt="" className="size-full rounded-full" />
              {selected ? (
                <span className="absolute inset-0 flex items-center justify-center bg-black/30 text-white" aria-hidden="true">
                  <Check className="size-6" strokeWidth={3} />
                </span>
              ) : null}
            </span>
            <span className={cn(
              "w-full truncate text-xs font-semibold",
              appearance === "onboarding"
                ? selected ? "text-sm font-bold text-white" : "text-white"
                : selected
                  ? "bg-gradient-to-r from-amber-400 to-orange-500 bg-clip-text text-transparent"
                  : "text-foreground-secondary",
            )}>{name}</span>
          </button>
        );
      })}
    </div>
  );
}
