export function isAiPracticeChatPath(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);

  return (
    segments[0] === "ai-practice" &&
    segments.length === 3 &&
    segments[2] !== "character"
  );
}

export function isAskChatPath(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);

  return segments[0] === "ask" && segments.length === 2;
}

export function isMessagingChatPath(pathname: string): boolean {
  return isAiPracticeChatPath(pathname) || isAskChatPath(pathname);
}
