import { SessionScreen } from "@/components/session-screen";

export const instant = false;

export default async function SessionPage({
  params,
}: {
  params: Promise<{ pin: string }>;
}) {
  const { pin } = await params;

  return <SessionScreen pin={pin.toUpperCase()} />;
}
