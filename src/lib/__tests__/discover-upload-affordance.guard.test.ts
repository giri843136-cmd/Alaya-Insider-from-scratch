/**
 * GUARD — "Upload a photo" must actually open the photo chooser.
 *
 * The reported defect: the control labelled "Upload a photo" was only a tab.
 * Clicking it switched mode — and because photo mode is the default, clicking
 * it changed nothing at all. The page had a perfectly working picker in
 * "Choose a photo" and a render-correct DOM, so nothing looked broken; the
 * label simply promised an action it did not perform.
 *
 * A status-code or DOM-presence test cannot catch this, so these assertions
 * pin the wiring itself: the photo tab invokes the file input, the deferred
 * open is armed when the input has not mounted yet, and the text tab never
 * opens a picker.
 */
import fs from 'node:fs';
import path from 'node:path';

const SRC = 'src/app/(public)/discover/DiscoverClient.tsx';

const read = () => fs.readFileSync(path.join(process.cwd(), SRC), 'utf8');

/** Comments removed: the reasoning quotes the label and the call it must make. */
const code = () =>
  read()
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

describe('discover upload affordance', () => {
  it('the "Upload a photo" tab opens the file chooser instead of only switching tabs', () => {
    const src = code();
    // The image tab's handler must reach the input.
    const tabHandler = /if \(m === 'image'\)[\s\S]{0,400}?inputRef\.current\?\.click\(\)/.exec(src);
    expect(tabHandler ? '' : 'the photo tab handler never calls inputRef.current.click()').toBe('');
    // ...and must still switch the tab.
    expect(/setMode\(m\)/.test(src) ? '' : 'the tab handler no longer switches mode').toBe('');
  });

  it('arms a deferred open when the input has not mounted yet', () => {
    const src = code();
    // From the text tab the photo panel is not rendered, so the click has to be
    // replayed once the panel commits.
    expect(
      /pickAfterMount\.current = mode !== 'image'/.test(src)
        ? ''
        : 'a click from the text tab would fire against an unmounted input and be lost',
    ).toBe('');
    const deferred = /useEffect\(\(\) => \{[\s\S]{0,400}?pickAfterMount\.current[\s\S]{0,400}?inputRef\.current\?\.click\(\)[\s\S]{0,120}?\}, \[mode\]\)/.exec(src);
    expect(deferred ? '' : 'the deferred open is never performed after the photo panel mounts, keyed on mode').toBe('');
  });

  it('never opens a file picker from the text tab', () => {
    const src = code();
    const tabHandler = /onClick=\{\(\) => \{([\s\S]*?)\}\}/.exec(src)?.[1] ?? '';
    expect(tabHandler.length > 0 ? '' : 'could not locate the tab click handler').toBe('');
    // The only guarded branch is the image one.
    expect(/if \(m === 'image'\)/.test(tabHandler) ? '' : 'the picker call is not guarded to the image tab').toBe('');
  });

  it('keeps the labelled chooser inside the photo panel working', () => {
    const src = code();
    expect(
      /Choose a photo/.test(read()) ? '' : 'the in-panel "Choose a photo" button was removed',
    ).toBe('');
    expect(
      /onClick=\{\(\) => inputRef\.current\?\.click\(\)\}/.test(src)
        ? ''
        : 'the in-panel chooser no longer opens the picker',
    ).toBe('');
  });
});
