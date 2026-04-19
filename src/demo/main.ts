import { typoAnimation } from "../index";
import "./styles.css";

const textInput = document.querySelector<HTMLInputElement>("#text-input");
const previewRoot = document.querySelector<HTMLElement>("#preview-root");

if (!textInput || !previewRoot) {
  throw new Error("Demo markup is incomplete.");
}

const text = typoAnimation.create({
  root: previewRoot,
  delay: 28,
  offset: 14,
  duration: 220
});

textInput.addEventListener("input", () => {
  text.setText(textInput.value);
});
