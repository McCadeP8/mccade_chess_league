import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { loadBook } from "../chess/openings";
import { App } from "./App";
import "flag-icons/css/flag-icons.min.css";
import "./styles.css";
import "./think.css";
import "./phone.css";

const root = createRoot(document.getElementById("root")!);
// Without the book bots still play, only without opening knowledge, so a failed load is no reason to stop.
void loadBook().catch(console.error).then(() => root.render(<StrictMode><App /></StrictMode>));
