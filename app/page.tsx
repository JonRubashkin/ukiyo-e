import Converter from "@/components/Converter";

export default function Home() {
  return (
    <div className="page">
      <header className="page__header">
        <h1>Ukiyo-e Photo Converter</h1>
        <p>
          Classical image processing — bilateral smoothing, edge inking, and
          perceptual color quantization — runs entirely in your browser.
        </p>
      </header>
      <Converter />
    </div>
  );
}
