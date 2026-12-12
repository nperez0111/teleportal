import { useEffect, useRef } from "react";
import { createTeleportalDevtools } from "teleportal/devtools";

export function TeleportalDevtoolsPanelReact() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const panel = createTeleportalDevtools();
    containerRef.current.append(panel);
    return () => panel.remove();
  }, []);

  return <div ref={containerRef} style={{ height: "100%", width: "100%" }} />;
}
