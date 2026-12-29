import { Component, type ReactNode } from "react";
import { Link, usePath } from "./router";
import { About } from "./pages/About";
import { Analyze } from "./pages/Analyze";
import { Guide } from "./pages/Guide";
import { Home } from "./pages/Home";
import { Report } from "./pages/Report";

class Guard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    return this.state.error ? <main className="page"><h1>Something went wrong on this page</h1><p>Your analysis is saved in this browser. Reload the page to continue where you left off.</p><button className="btn primary" onClick={() => location.reload()}>Reload the page</button><p className="small muted">{this.state.error.message}</p></main> : this.props.children;
  }
}
export function App() {
  const path = usePath(), on = (p: string) => (path === p || (p !== "/" && path.startsWith(p)) ? "page" : undefined);
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <header className="sign">
      <Link to="/" className="brand" aria-current={on("/")}>CodonTrail</Link>
      <nav aria-label="Main"><Link to="/analyze" aria-current={on("/analyze")}>Analyze</Link><Link to="/guide" aria-current={on("/guide")}>Guide</Link><Link to="/about" aria-current={on("/about")}>About</Link></nav>
    </header>
    <div id="main"><Guard key={path.split("/")[1]}>
      {path === "/" ? <Home /> : path === "/analyze/report" ? <Report /> : path.startsWith("/analyze") ? <Analyze /> : path === "/guide" ? <Guide /> : path === "/about" ? <About /> :
        <main className="page"><h1>This trail doesn't lead anywhere</h1><p>The page doesn't exist or has moved.</p><Link to="/" className="btn primary">Go to the home page</Link></main>}
    </Guard></div>
    <footer className="foot"><span>Your sequences stay on this computer.</span><span>Free to use. <Link to="/about">About, privacy and citations</Link></span></footer>
  </>;
}
