// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { useEffect, useState } from "react";
import StyleGuide from "./StyleGuide";
import { Lamp } from "./pixel";

function useRoute() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => { setHash(window.location.hash); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash.startsWith("#/styles") ? "styles" : "home";
}

export default function App() {
  const route = useRoute();
  if (route === "styles") return <StyleGuide />;
  return (
    <main className="hello">
      <Lamp color="#f0c674" />
      <h1>Hello World</h1>
      <a className="wood-button" href="#/styles">View Hello Styles</a>
    </main>
  );
}
