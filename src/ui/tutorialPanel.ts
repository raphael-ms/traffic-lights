import { STEPS, Tutorial } from '../game/tutorial';
import { el } from './dom';

/** Bottom-left card with the current tutorial step. */
export class TutorialPanel {
  readonly root = el('div', 'panel tutorial');
  private step = el('div', 'tut-step');
  private title = el('div', 'tut-title');
  private text = el('div', 'tut-text');
  private shown = '';

  constructor(
    private tutorial: Tutorial,
    private onComplete: (title: string) => void,
  ) {
    const skip = el('button', 'tut-skip', 'Skip tutorial');
    skip.addEventListener('click', () => {
      tutorial.dismiss();
      this.refresh();
    });
    this.root.append(this.step, this.title, this.text, skip);
    this.refresh();
  }

  update(): void {
    const before = this.tutorial.current;
    if (this.tutorial.update() && before) this.onComplete(before.title);
    this.refresh();
  }

  refresh(): void {
    const s = this.tutorial.current;
    if (!s) {
      this.root.style.display = 'none';
      return;
    }
    this.root.style.display = 'block';
    if (this.shown === s.id) return;
    this.shown = s.id;
    this.step.textContent = `Tutorial · step ${this.tutorial.index + 1} of ${STEPS.length}`;
    this.title.textContent = s.title;
    this.text.textContent = s.text;
    this.root.classList.remove('pop');
    void this.root.offsetWidth;
    this.root.classList.add('pop');
  }
}
