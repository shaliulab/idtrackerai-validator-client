// HelpTab.js  —  "How to use" tab: a guide to the app, with a table of contents.
//
// Static text. When a feature, button or shortcut changes, update it here too.

import React from 'react';
import UpdateCheck from './UpdateCheck';
import TutorialVideos from './TutorialVideos';

const Key = ({ children }) => <kbd className="help-kbd">{children}</kbd>;

const SECTIONS = [
  { id: 'help-overview', title: 'What this app is for' },
  { id: 'help-start', title: 'Getting started' },
  { id: 'help-videos', title: 'Video tutorials' },
  { id: 'help-updates', title: 'Updates' },
  { id: 'help-viewer', title: 'Group viewer' },
  { id: 'help-pe', title: 'Proboscis extension (PE)' },
  { id: 'help-legs', title: 'Leg movements' },
  { id: 'help-leg-events', title: 'Leg events' },
  { id: 'help-flight', title: 'Flight' },
  { id: 'help-ethogram', title: 'Ethograms' },
  { id: 'help-ethoscope', title: 'Ethoscope' },
  { id: 'help-qc', title: 'QC' },
  { id: 'help-annotate', title: 'Annotate' },
  { id: 'help-review', title: 'Review clips' },
  { id: 'help-exchange', title: 'Drive exchange' },
  { id: 'help-pose', title: 'Pose' },
  { id: 'help-sleap', title: 'SLEAP labels' },
  { id: 'help-gpu-queue', title: 'GPU queue' },
  { id: 'help-overview-tab', title: 'Metadata overview' },
  { id: 'help-data', title: 'Data management' },
  { id: 'help-monitor', title: 'Monitor' },
  { id: 'help-collector', title: 'Data collector' },
  { id: 'help-touch', title: 'Phones & tablets' },
  { id: 'help-keys', title: 'Keyboard & mouse' },
  { id: 'help-glossary', title: 'Glossary' },
];

function Section({ id, title, children }) {
  return (
    <section id={id} className="card help-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

const SHORTCUTS = [
  ['Anywhere', [
    [<><Key>Ctrl</Key>+<Key>0</Key> / <Key>1</Key> / <Key>2</Key> / <Key>3</Key> / <Key>4</Key> / <Key>5</Key> / <Key>6</Key> / <Key>7</Key> / <Key>8</Key> / <Key>9</Key></>, 'Switch to Data collector / Group viewer / PE / Ethograms / QC / Pose / Metadata overview / Data management / Monitor / How to use (the tabs, left to right)'],
  ]],
  ['Annotate', [
    [<><Key>1</Key>…<Key>9</Key> or <Key>Shift</Key>+<Key>1</Key>…<Key>9</Key></>, 'Local identity of the selected box (of the next box drawn when none is selected)'],
    [<><Key>Shift</Key>+<Key>0</Key>, <Key>Ctrl</Key>+<Key>Shift</Key>+<Key>1</Key>…<Key>9</Key></>, 'Local identity 10, 11…19 (with 10 or more flies, two digits typed quickly do the same)'],
    [<Key>Enter</Key>, 'Save the frame and open the next one'],
    [<><Key>Ctrl</Key>+<Key>S</Key></>, 'Save all: this frame and every frame of the scenes opened in this session, staying here. From a possible swap of split flies you have not checked, the frames wait (listed above the image)'],
    [<><Key>←</Key> / <Key>→</Key> or <Key>D</Key> / <Key>F</Key></>, 'Previous / next frame of the scenes (Shift: scene), D / F as in CVAT'],
    [<><Key>U</Key> / <Key>Del</Key> or <Key>Backspace</Key> / <Key>Tab</Key></>, 'No label / delete the box / next box (Shift+Tab: previous)'],
    [<><Key>N</Key> / <Key>Shift</Key>+<Key>N</Key>, then drag</>, 'New shape (a box of this frame only) / new track (kept in the next frames until hidden); the same key or Esc cancels'],
    [<Key>H</Key>, 'Hide the selected track from this frame on'],
    [<Key>P</Key>, 'Copy the frame before only inside the dashed region under the pointer'],
    [<><Key>Shift</Key>+<Key>P</Key></>, 'Copy all the boxes of the frame just before (as you left it)'],
    [<Key>.</Key>, 'Repeat the last action (button or key), as in Vim'],
    [<Key>C</Key>, 'Copy this frame’s boxes inside the dashed region (or the box) under the pointer into the next N frames, up to the end of the scene'],
    [<><Key>Z</Key> / <Key>Shift</Key>+<Key>Z</Key></>, 'Zoom to the next region to look at (dashed orange, listed under "Where to look") / the whole frame'],
    [<Key>I</Key>, 'Identities: each tracked dot in the colour of the fly the integration gives it, with its number where no box says it (solid: a label a person gave its fragment; outlined: idtrackerai\'s own)'],
    [<Key>L</Key>, 'Limits: the blobs (or YOLO squares) the box being drawn or the selected box covers; thick = the one the integration matches it with; red = labelled as another fly, so the box would take that fly\'s fragment'],
    [<Key>M</Key>, 'Full screen: only the frame, its navigation and the labels (M or Esc leaves it)'],
    ['Carry labels (checkbox)', 'A label you change is carried to the next frames of the scene along the fly\'s idtrackerai fragment (until it ends or a frame you saved); those frames are saved when you leave them'],
    ['f65× on a box', 'One idtrackerai blob holds this fly and another (a crossing): its fragment is given to neither box, so labels you give here are not carried through it'],
    ['↳ on a box', 'Its label comes from a frame you saved where you gave it to the same idtrackerai fragment (in this chunk), not from this frame: the integration does the same. Leave it if it looks right'],
    [<><Key>G</Key> / <Key>Shift</Key>+<Key>G</Key></>, 'Next / previous frame flagged by the solver and not saved yet (also ◀ ⚑ / ⚑ ▶)'],
    [<Key>J</Key>, 'Next uncertain frame of this scene (also Uncertain ▶): only opens it, the frames passed over are not saved. With Continuity v2'],
    [<><Key>Shift</Key>+<Key>T</Key></>, 'idtrackerai → end: idtrackerai\'s boxes on every frame after this one to the end of the scene, saved (asks first with the number of frames and of those already saved, which are overwritten); this frame and the ones before are not changed. Ctrl+Z (nothing left to undo in the frame) or ↶ Undo idtrackerai takes it back'],
    [<><Key>Ctrl</Key>+<Key>Z</Key></>, 'Undo in this frame (with nothing left to undo there: the last idtrackerai → end, after asking)'],
    [<Key>Esc</Key>, 'Cancel the box being drawn, leave full screen, or select no box'],
    ['Drag on the frame', 'Inside a box: move it; its edges or corners: resize it; outside the boxes (or right / middle drag, or Shift+drag): pan. A click outside selects no box'],
    ['Wheel / double click on the frame', 'Zoom at the pointer / the whole frame'],
    [<Key>?</Key>, 'Show or hide the list of shortcuts under the boxes table (Keyboard shortcuts; hidden at first, kept in this browser)'],
  ]],
  ['Review clips', [
    [<Key>O</Key>, 'OK: the clip shows what it should (saved with the note, then the next item not reviewed opens)'],
    [<Key>X</Key>, 'Not OK'],
    [<><Key>←</Key> <Key>→</Key> or <Key>K</Key> <Key>J</Key></>, 'Previous / next item in the list'],
    [<Key>N</Key>, 'Next item not reviewed'],
    [<><Key>Space</Key> / <Key>R</Key></>, 'Play / pause the clip; play it from the start'],
  ]],
  ['Data collector', [
    ['Click on the frame (while adding a ROI)', 'Add a point; right click removes the nearest one'],
    [<Key>Enter</Key>, 'Finish the ROI being drawn'],
    [<Key>Esc</Key>, 'Cancel the ROI being drawn'],
    [<><Key>←</Key> / <Key>→</Key></>, 'Previous / next frame (with Shift: 10 s)'],
    [<><Key>Ctrl</Key>+<Key>S</Key></>, 'Save the settings file'],
    ['Wheel / drag / double click on the frame', 'Zoom / pan / fit'],
  ]],
  ['Group viewer', [
    [<><Key>1</Key> / <Key>7</Key></>, 'Previous / next chunk'],
    [<><Key>2</Key> / <Key>6</Key></>, 'Back / forward 10 s'],
    [<><Key>3</Key> / <Key>5</Key></>, 'Back / forward 1 s'],
    [<Key>4</Key>, 'Play / pause'],
    ['Mouse wheel on the frame', 'Scrub (one notch = "Playback framerate" frames); pauses playback'],
    ['Middle click on the frame', 'Play / pause'],
    ['Hover over the frame', 'Magnifying glass (unless its box is unticked)'],
  ]],
  ['Pose', [
    [<><Key>←</Key> / <Key>→</Key></>, 'Previous / next frame (with Shift: 10 frames)'],
    [<><Key>↑</Key> / <Key>↓</Key></>, 'Previous / next fly'],
    ['Hover a body part or its table row', 'Its name, confidence and position'],
  ]],
  ['SLEAP labels', [
    [<><Key>←</Key> / <Key>→</Key></>, 'Previous / next frame of the list'],
    [<Key>Enter</Key>, 'Start an unlabelled frame from the prediction drawn (also: double click)'],
    [<><Key>Tab</Key> / <Key>Shift</Key>+<Key>Tab</Key></>, 'Select the next / previous point'],
    [<><Key>V</Key> / right click on a point</>, 'Mark the point visible / not visible'],
    [<Key>R</Key>, 'Rotate every point 180° around the thorax (head and abdomen swapped)'],
    ['Click the image', 'Place the selected point when it is not placed yet'],
    [<><Key>Ctrl</Key>+<Key>Z</Key></>, 'Undo the last change'],
    [<><Key>Ctrl</Key>+<Key>S</Key></>, 'Write the file now'],
    ['Wheel / drag the image / double click', 'Zoom / pan / reset the zoom'],
  ]],
  ['PE', [
    [<><Key>1</Key>–<Key>7</Key></>, 'Verdict for the selected bout: pe, feed, groom, walk, other, merge, unsure (same key again removes it)'],
    [<><Key>Shift</Key>+<Key>1</Key>–<Key>7</Key></>, 'Same verdict for every bout of the burst'],
    [<><Key>0</Key> / <Key>Backspace</Key></>, 'Clear the selected bout\'s verdict'],
    [<><Key>←</Key> / <Key>→</Key></>, 'Previous / next burst'],
    [<><Key>↑</Key> / <Key>↓</Key></>, 'Previous / next bout'],
    [<Key>n</Key>, 'Next burst with an unlabeled bout'],
    [<><Key>k</Key> / <Key>j</Key></>, 'Next / previous unreviewed burst (audit mode)'],
    [<><Key>Ctrl</Key>+<Key>Shift</Key>+<Key>1</Key>–<Key>9</Key></>, 'Select the Nth fly'],
    ['Drag on a trace', 'Scrub the burst video'],
    [<><Key>Shift</Key>+drag on the distance trace</>, 'Draw a ground-truth event'],
  ]],
  ['Leg movements', [
    [<><Key>1</Key>–<Key>7</Key></>, 'What the fly does: middle legs, grooming, walk / turn, one shift, pose error, other, unsure (same key again removes it)'],
    [<><Key>l</Key> / <Key>r</Key> / <Key>b</Key></>, 'Leg seen moving: left / right / both (same key again removes it)'],
    [<><Key>t</Key> / <Key>g</Key> / <Key>o</Key> / <Key>x</Key></>, 'The moving leg touches the other fly / grazes it / does not touch it / no other fly in the clip (same key again removes it)'],
    [<><Key>p</Key> / <Key>Shift</Key>+<Key>P</Key></>, 'The other fly touches the focal fly / does not (same key again removes it)'],
    [<><Key>0</Key> / <Key>Backspace</Key></>, 'Clear the review of the event'],
    [<><Key>←</Key> / <Key>→</Key></>, 'Previous / next event'],
    [<><Key>n</Key> / <Key>Shift</Key>+<Key>n</Key></>, 'Next / previous event without a verdict'],
    [<><Key>Space</Key> / <Key>Enter</Key></>, 'Play or pause / play the event again'],
    ['Click on the trace', 'Seek the movie there'],
  ]],
  ['Flight', [
    [<><Key>1</Key>–<Key>9</Key></>, 'Verdict: flight, jump, aborted flight, wing display, walk / run, pose error, other, unsure, groom (same key again removes it)'],
    [<Key>t</Key>, 'Verdict: tumbling (the fly tumbles / rolls over or falls, no take-off)'],
    [<><Key>d</Key> / <Key>Shift</Key>+<Key>D</Key></>, 'Displaced: yes / no'],
    [<><Key>c</Key> / <Key>Shift</Key>+<Key>C</Key> / <Key>x</Key></>, 'Partner contact: yes / no / no other fly'],
    [<><Key>,</Key> / <Key>.</Key></>, 'One movie frame back / forward (pauses)'],
    [<><Key>0</Key> / <Key>Backspace</Key></>, 'Clear the review of the candidate'],
    [<><Key>←</Key> / <Key>→</Key></>, 'Previous / next candidate'],
    [<><Key>n</Key> / <Key>Shift</Key>+<Key>n</Key></>, 'Next / previous candidate without a verdict'],
    [<><Key>Space</Key> / <Key>Enter</Key></>, 'Play or pause / play the candidate again'],
    [<Key>?</Key>, 'Show / hide the short help of the verdicts'],
    ['Click on the clip bar or the traces', 'Seek the movie there'],
  ]],
  ['Ethograms', [
    [<><Key>↑</Key> / <Key>↓</Key></>, 'Previous / next fly'],
    [<><Key>←</Key> / <Key>→</Key></>, 'Move the cursor 1 s (with Shift: 10 s, Ctrl: 60 s, Ctrl+Alt: 10 min)'],
    [<><Key>+</Key> / <Key>−</Key></>, 'Zoom in / out around the cursor'],
    [<Key>Space</Key>, 'Play / pause the movie'],
    ['Wheel on the ethogram or the DEG labels strip', 'Zoom around the pointer (Shift+wheel: pan)'],
    ['Drag on the ethogram', 'Pan; a click moves the cursor, a double click zooms in'],
    [<><Key>Shift</Key>+drag on the ethogram</>, 'Select seconds to label for deepethogram'],
    [<><Key>[</Key> / <Key>]</Key></>, 'Start / end the selection at the cursor (Esc drops it)'],
    [<><Key>1</Key> … <Key>6</Key>, <Key>0</Key></>, 'Label the selection (else the cursor\'s second) for DEG: 1 walk, 2 groom, 3 feed, 4 inactive + micromovement, 5 inactive, 6 inactive + PE, 0 background; Delete = None, removes its labels'],
    [<><Key>Ctrl</Key>+<Key>Z</Key></>, 'Ethograms: undo the last DEG label applied'],
    [<><Key>Ctrl</Key>+<Key>Y</Key>, <Key>Ctrl</Key>+<Key>Shift</Key>+<Key>Z</Key></>, 'Ethograms: redo the last DEG label undone'],
    [<><Key>,</Key> / <Key>.</Key></>, 'Previous / next leg event (of the ones shown: filters): the cursor and the movie go there; with Event card on it plays in place of the movie. Also in the Leg events tab'],
    [<Key>a</Key>, 'Supercut on / off: the leg events one after the other, fast-forwarding between them'],
    ['Click on the Leg events strip', 'Play that leg event'],
    [<><Key>F</Key> / <Key>Shift</Key>+<Key>F</Key></>, 'Next / previous flight call (airborne by default; the Flight bar\'s select: tumbling, or both)'],
    ['Click on the Flight lane', 'Go to that flight call (its details in the Flight bar)'],
  ]],
];

export default function HelpTab() {
  const jump = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="help">
      <nav className="help-toc card">
        <div className="card-header">Contents</div>
        <ul>
          {SECTIONS.map((s) => (
            <li key={s.id}><button onClick={() => jump(s.id)}>{s.title}</button></li>
          ))}
        </ul>
      </nav>

      <div className="help-body">
        <Section id="help-overview" title="What this app is for">
          <p>
            The FlyHostel Viewer is used to review the results of tracking flies in
            FlyHostel experiments. In each experiment several flies share an arena
            and are filmed for days. <b>YOLOv7</b> finds the flies in every frame,
            and <b>idtrackerai</b> assigns each fly an <i>identity</i> that it keeps
            for the whole recording.
          </p>
          <p>The app lets you:</p>
          <ul>
            <li><b>check identities</b> frame by frame, and find the frames where tracking failed or was corrected (Group viewer);</li>
            <li><b>annotate proboscis extension</b> events picked up by the pose pipeline (PE tab);</li>
            <li><b>browse each fly's behaviour</b> over the whole experiment and export sleep bout videos (Ethograms);</li>
            <li><b>count the frames that do not track every fly</b> of the loaded experiment, chunk by chunk, and check the quality of each fly's pose (QC);</li>
            <li><b>inspect the pose of one fly</b> frame by frame, with the confidence of each body part (Pose);</li>
            <li><b>see which experiments exist</b>, by genotype, group size, sex and any other metadata (Overview);</li>
            <li><b>free disk space</b> by deleting experiments that are backed up (Data management).</li>
          </ul>
          <p className="help-note">
            Each tab name shows its shortcut (<Key>Ctrl</Key>+<Key>1</Key>…<Key>8</Key>).
            Hover over a button to see what it does.
          </p>
        </Section>

        <Section id="help-start" title="Getting started">
          <ol>
            <li>
              <b>Load an experiment.</b> Choose one in <i>Browse available experiments…</i>
              in the top bar. All tabs follow the loaded experiment. Each browser tab (and each
              computer or phone) has its own: loading an experiment here does not change what others
              are looking at, two tabs can show two experiments side by side, and reloading a tab keeps
              its experiment and frame. A new tab starts with the experiment this browser loaded last.
              Experiments not analyzed
              yet (no database, listed under <i>No database</i>, or <i>Open</i> in the
              Overview) show their recording and, once idtrackerai has started on them, its
              blobs; the PE and Ethograms tabs are grayed out for them. Next to the picker,{' '}
              <i className="fa fa-copy" /> copies the experiment name, and the loaded experiment's
              folder (basedir) is shown with its own <i className="fa fa-copy" /> (hover it for where
              the folder really is on disk).
            </li>
            <li>
              <b>Choose the tracking source.</b> Ticking <i>Validated tracking</i> reads
              identities from the validated tables (<code>IDENTITY_VAL</code>,{' '}
              <code>ROI_0_VAL</code>) instead of the raw tracking. Each experiment starts on
              the validated tables when it has more than one fly and they exist. Your
              choice (for this browser tab only) lasts until the next experiment is loaded.
              The <i>Tracking</i> menu next to it switches from the database to{' '}
              <i>blobs_collection</i>: the blobs idtrackerai saved for the displayed chunk
              (<code>idtrackerai/session_&lt;chunk&gt;/</code>, most advanced step), handy to
              check an ongoing run. The tag beside it names the file (hover for when it was
              written); identity 0 means idtrackerai has not assigned one yet. The first
              frame of a chunk takes a few seconds while the file loads. <i>None</i> shows
              the recording only. Sources the experiment does not have are grayed out.
            </li>
            <li>
              <b>Watch the console.</b> The panel at the bottom shows messages, errors and the
              progress of long jobs, such as video exports. Next to a bar, the step running now (e.g. Integrate's
              "Building report (jumps, missing tracks)" after its bars reach 99 %) and, after a minute, for how long.
              Click its title to fold it and drag its top edge to resize it.
            </li>
            <li>
              <b>Resize cards.</b> Most cards with a list or a table (Tracking, Navigation, ROIs,
              Validation CSV, the Overview charts and tables, the Data management table) can be
              made shorter or taller by dragging their bottom edge; the height is remembered.
              Double click the edge to return to the natural height.
            </li>
          </ol>
          <p className="help-note">
            The top bar also switches between light and dark theme. The small code in the
            top right corner is the version and git commit of the running server; a{' '}
            <code>*</code> means it ran with uncommitted changes. Include it when you report a problem.
            Click it to check for updates.
          </p>
        </Section>

        <Section id="help-videos" title="Video tutorials">
          <p>
            Short screen recordings of the app in use, with captions (no sound). Click a chapter to jump there.
          </p>
          <TutorialVideos />
        </Section>

        <Section id="help-updates" title="Updates">
          <p>
            <b>Check for updates</b> asks GitHub for the latest release of the validator and compares it with the
            version this server runs. The app never checks by itself: only when you press the button.
          </p>
          <ul>
            <li>
              <b>Who can update.</b> Updating restarts the server for everyone using it, so it can only be done
              from a browser on the server computer itself (e.g. <code>http://localhost:5000</code> there, or
              through an ssh tunnel). Everyone else sees that an update is available and is asked to tell their
              admin.
            </li>
            <li>
              <b>Before updating</b>, ask the people using the server to save their work. Jobs still running (a
              pre-download being built, Prepare scenes, a swap check, an integration, a fetch, a send, clips being
              encoded…) would be stopped: the app
              lists them and asks again before stopping them. On the lab server (a systemd service) this includes every
              program the server started that is still running: preprocess-sample, crops of arenas, the GPU queue's
              jobs, integrations…, since restarting the service stops them all. Better wait until they end.
            </li>
            <li>
              <b>The lab server</b> (a git checkout) is updated in place: it must be on <code>master</code> with no
              uncommitted changes, otherwise the app says why and shows the commands to run by hand. The steps and
              their output are shown below the button. When the new version answers, the page reloads; if it does
              not start, the previous version is put back and restarted. Everything is logged to{' '}
              <code>~/.cache/idtrackerai-validator/update/update.log</code>.
            </li>
            <li>
              <b>Windows installs</b> download the release's Windows bundle, close the server window, install it
              and start the server again in a new window.
            </li>
            <li>
              <b>Plain pip installs</b> (not a git checkout): <b>Install … with pip and restart</b> runs the command
              shown under it (<code>python -m pip install --upgrade …</code> with the server's own python), then
              restarts the server; the pip output is shown below the button. If pip fails or the new version does not
              start, the previous version and the packages pip changed are put back.
            </li>
            <li>
              <b>Docker installs</b> are not updated from the app: it shows the commands instead. Every command shown
              has its own <b>Copy</b> button and can be pasted as it is; advice such as restarting the server is
              written under the commands, never in them.
            </li>
          </ul>
          <UpdateCheck />
        </Section>

        <Section id="help-viewer" title="Group viewer">
          <p>
            The frame is on the left and the tracking table and navigation on the right.
            Drag the bar between them to resize the frame; double click it to fit the
            frame to the window again.
          </p>

          <h3>The frame</h3>
          <ul>
            <li>
              Each fly is labelled at its centroid in its <b>identity colour</b>. Black means
              identity <b>0</b>: a detection that was not assigned to any fly. Use{' '}
              <i>Label</i> to show another field instead of the identity (area, fragment, …);
              the colour still follows the identity unless <i>Colour by label</i> is ticked, which
              colours each fly by the shown field instead (e.g. <code>local_identity</code> while
              identities are still 0; 0 stays black). The magnifier then follows it too.
            </li>
            <li>
              <b>Hover</b> to open a magnifying glass. Its border takes the colour of the fly
              nearest to the cursor, and that fly's identity is shown in its top-left corner.
              Untick <i>Magnifying glass</i> (next to <i>Colour by label</i>) to turn it off; the
              browser remembers it.
            </li>
            <li>
              <b>Scroll</b> over the frame to move through the video, and <b>middle click</b>{' '}
              to play or pause.
            </li>
            <li><i>Show pose</i> draws the pose skeletons when the experiment has them.</li>
          </ul>

          <h3>Tracking table</h3>
          <p>
            One row per detected fly in the current frame: position, identity, its metadata (sex,
            genotype, <i>GBX</i> (0 when the sheet has no GBX value), light cycle, <i>Age</i> = the sheet's{' '}
            <code>age_min</code>), idtrackerai details (local identity, fragment, area), the ZT time and the
            incubator's temperature (°C) and relative humidity (RH %) at that time (— when the
            incubator logged nothing then).
            You can type a frame number, a chunk or a frame index (within the displayed chunk) into the first columns to jump there.
          </p>
          <ul>
            <li><b>← z / z →</b> jump to the start of the previous / next sleep bout of that fly.</li>
            <li>
              <b>← i / i →</b> jump to the start of the previous / next interaction of that fly, with any fly (the interactions
              index of the interactions pipeline, <code>interactions/&lt;experiment&gt;_index.csv</code>). Grayed out when the
              experiment has no index yet or the fly has no interactions in it.
            </li>
            <li><b>etho</b> opens that fly's ethogram at the current frame.</li>
          </ul>

          <h3>Navigation</h3>
          <ul>
            <li>
              <b>Frame</b> and <b>Chunk</b> at the top of the card show where you are; type a number and press Enter
              to go there (Esc cancels). They work on any frame of the recording, also with a fly missing or in a chunk
              not analyzed yet. ZT is shown next to them when the frame has tracking rows.
            </li>
            <li>The <b>slider</b> covers the tracked frames (the whole recording while nothing is tracked).</li>
            <li>
              The <b>transport buttons</b> step by chunk, 30 s, 10 s and 1 s, and play or pause. They can leave the tracked frames, up to the ends of the recording.
            </li>
            <li>
              <i>Playback framerate</i> sets the playback speed and the number of frames
              skipped per scroll notch.
            </li>
            <li>
              <b>CVAT project</b> opens the experiment's CVAT project (named after the
              experiment) in a new tab. <b>Frame in CVAT</b> opens the displayed frame in its
              CVAT job; it is grayed out when the frame is not one of the frames selected for
              CVAT validation. <i className="fa fa-refresh" /> reloads the list after new tasks are uploaded.
            </li>
          </ul>

          <h3>ROIs &amp; segmentation</h3>
          <p>
            The card under Navigation lists the idtrackerai settings of the experiment:
            the configuration stored in the database, <code>&lt;date&gt;.toml</code>,{' '}
            <code>landmarks.toml</code> and <code>&lt;date&gt;.conf</code> (those present), with
            their intensity and area thresholds and number of animals. The files are only read here, never changed.
          </p>
          <ul>
            <li>Tick a source in the <b>ROIs</b> column to draw its ROIs on the frame in that colour. A dashed ROI is cut out of the mask; numbers mark the ROIs of a source with several (landmarks).</li>
            <li>Click a source's name to list its ROIs.</li>
            <li>
              Pick a source in the <b>Segment</b> column to segment every displayed frame with its
              settings, as idtrackerai would. Blobs are filled in green, and the number of blobs and their
              areas are shown under the table (in red when it differs from the number of animals).
              This works for experiments without database too, to check the settings before tracking.
              Background subtraction and resolution reduction are not applied in the preview.
            </li>
            <li>Both choices are kept when you open another experiment. <i className="fa fa-refresh" /> reads the files again.</li>
          </ul>
        </Section>

        <Section id="help-pe" title="Proboscis extension (PE)">
          <p>
            The pose pipeline finds candidate <b>bouts</b> where a fly may extend its
            proboscis. Bouts close in time are grouped into <b>bursts</b>. Here you watch
            each burst and say what each bout really is.
          </p>

          <h3>Layout</h3>
          <ul>
            <li>
              <b>Top card:</b> pick a burst. It has previous / next burst, jumps to the next
              unlabeled burst, and lets you go to a burst id or position. <i>Find PE near</i>{' '}
              selects the PE bout closest to a ZT time or frame number. <i>⤓ video</i>{' '}
              records the burst view to a file.
            </li>
            <li>
              <b>Media:</b> the burst clip with the pose drawn on top (untick <i>pose</i> to
              hide it), the pose alone on white, and two traces: proboscis distance and pose
              confidence. A vertical line follows the video.
              Drag on a trace to scrub the video.
            </li>
            <li>
              <b>Bouts table:</b> one row per bout of the burst. Click a row (or use{' '}
              <Key>↑</Key>/<Key>↓</Key>) to select it.
            </li>
            <li>
              <b>Current media</b> (right): the files loaded for this burst, useful when a
              video or trace is missing.
            </li>
          </ul>
          <p className="help-note">
            Drag the bar under the media to give it more or less height, and the bar left
            of <i>Current media</i> to resize that panel. Double click either bar to reset it.
          </p>

          <h3>Giving verdicts</h3>
          <p>
            Each bout gets one of <b>pe, feed, groom, walk, other, merge, unsure</b>. Verdicts
            are saved as soon as you click.
          </p>
          <ul>
            <li>
              <b>★</b> marks the pipeline's prediction. Until you choose, that button is
              shown in <span className="help-pending">yellow italics</span>: it is the
              default, but not confirmed by a person.
            </li>
            <li>Clicking the selected verdict again removes it.</li>
            <li>The dashed buttons of the first row give the same verdict to every bout of the burst.</li>
            <li><i>pred:</i> shows the raw pipeline label, even after you annotate.</li>
          </ul>

          <h3>Ground-truth segmentation</h3>
          <p>
            To mark the true start and end of events, <Key>Shift</Key>+drag on the distance
            trace. Click a green bar to delete it. <i>seg: hidden</i> hides the automatic
            segmentation so it does not bias you. When the window is complete, tick{' '}
            <i>segmentation done</i>.
          </p>

          <h3>Audit mode</h3>
          <p>
            Goes through the bursts listed in the audit file (<code>PE_AUDIT_CSV</code> on
            the server, all flies), in its order, switching fly as needed. It shows how
            many are done, and <Key>k</Key>/<Key>j</Key> jump to the next / previous one
            still to review. Without audit mode, bursts are sorted by score or, with{' '}
            <i>sort chronologically</i>, by time.
          </p>

          <h3>Starting over</h3>
          <p>
            <i>Delete human annotations…</i> (top right of the tab) removes every verdict and
            ground-truth segment entered for the loaded experiment. You must type the
            experiment name to confirm. The rows are first saved to a backup file next to the
            database. The automatic segmentation is kept.
          </p>
        </Section>

        <Section id="help-legs" title="Leg movements">
          <p>
            Validation of the <b>middle-leg movement detector</b> (<code>leg_movements.py</code> of the analysis repository): from
            the raw pose, it finds a middle leg whose tip moves away from its resting position and back at least 3 times, while
            the thorax stays in place. Here you watch every event and say what the fly is really doing. The tab does not need a
            loaded experiment: events of any fly are played in that fly's movie (the one of the Ethograms tab).
          </p>
          <p id="help-clip-encoding">
            Many flies have only a <b>partial movie</b>: just some 5-minute chunks are encoded, the rest would play grey. Before an
            event is shown, the server checks its chunk; when it is missing, the server encodes it from the fly's single-animal
            video (a few seconds a chunk) and the video says <i>encoding this clip…</i> until it plays. The next 5 events are
            prepared the same way while you watch. An event that cannot be encoded (no single-animal video of its chunk, or the
            encoding failed) says <i>no video for this event</i> and is <b>stepped over</b> by ←/→, <i>n</i> and <i>next after
            verdict</i>: it stays unreviewed, is marked ⊘ in the table (the reason on hover) and counted as <i>N without video
            (skipped)</i> next to the reviewed count. Clicking it in the table still opens it. The Flight tab does the same.
          </p>
          <h3>Layout</h3>
          <ul>
            <li>
              <b>Top card:</b> the queue: every event of one fly, or a <i>random sample of every fly</i> (the same size and seed
              always give the same events, so you can stop and continue later). Narrow it to the events <i>while immobile</i>{' '}
              (the fly had been immobile for at least 10 s in its sleep trace), of the <i>middle legs alone</i> (no front or hind
              leg stroke at the same time), or both. <i>Counted movements</i> are the events the classifier counts as real
              middle-leg movements in the per-fly counts (<code>leg_movements_per_fly.py</code>): all of them, those <i>near
              another fly</i> (during a contact, centroids within 4 mm, or in the 10 s after it) or those <i>away from other
              flies</i>. Playback speed, seconds shown before and after the event, loop.{' '}
              <i>Hide detector's call</i> hides the trace and the detector's columns, to judge from the movie only.{' '}
              <i>⤓ reviews (csv)</i> downloads every review with the detector's numbers of the event.
            </li>
            <li>
              <b>Movie and trace:</b> the event plays in a loop. The trace is what the detector saw: for every leg tip, its
              distance from its resting position in body lengths (middle left: blue solid; middle right: orange dashed; front:
              green dotted; hind: purple dash-dot), the stroke threshold (0.08), the strokes of each middle leg (bars), and the
              speed of the thorax (strokes do not count above the dashed line). The shaded band is the event; the vertical line
              follows the movie; click to seek.
            </li>
            <li>
              <b>Verdict:</b> <i>middle legs</i> (a middle leg moves repeatedly, the other legs stay still), <i>grooming</i>{' '}
              (with the front or hind legs), <i>walk / turn</i>, <i>one shift</i> (a single posture adjustment), <i>pose
              error</i> (nothing moves, the keypoints jump), <i>other</i>, <i>unsure</i>; which leg you saw moving; whether the
              moving leg <i>touches the other fly</i>, <i>grazes it</i> (barely brushes it, or you cannot tell), <i>does not touch
              it</i>, or there is <i>no other fly</i> in the clip (the event line says which fly was near, and the classifier's
              probability, unless the detector's call is hidden); separately, whether the <i>other fly touches the focal fly</i>
              (any part of it, during the movement or the second before: an event can be "does not touch" and "touched by partner");
              <i>body</i>: whether the focal fly's body moves during the shaded window, <i>still</i> (only the leg moves: a pure
              rejection, key <b>s</b>), <i>jolt</i> (the body shifts or pushes but the fly stays in place, <b>j</b>) or{' '}
              <i>moves away</i> (it walks off, runs, flies or jumps, <b>m</b>); movement just before or after the window goes in the
              notes; notes. The keys line under the table folds with its <i>keys</i> button.
              Every change is saved at once (<code>leg_annotations.db</code>, next to the PE annotations), with your user name.
            </li>
            <li>
              <b>Sorting the table:</b> click (or tap) a column name to sort the events by it: numbers by value (durations,
              seconds immobile, the tip score, p), ZT by time, text alphabetically (FlyHostel2 before FlyHostel10); click again to
              reverse, a third time, or on <b>#</b>, to go back to the selection's own order (the arrow shows the sorted column;
              <b>#</b> keeps each event's place in the selection). Empty cells always come last. ← / →, <i>prev</i> / <i>next</i>,
              <i>next unreviewed</i> and <i>next after verdict</i> follow the rows as shown. Saving a verdict does not move rows
              while you review (sort again to take it into account). The browser remembers the sort.
            </li>
            <li>
              <b>Model:</b> when the leg-kick classifier's predictions are there (<code>model/gui_predictions.csv</code> of the
              detector's folder), the row under the verdict shows its calls on the event: <i>rejection</i> (the event is a middle-leg
              movement, from p_middle), <i>touch</i> (the moving leg touches the other fly, from p_touch; only for rejections) and{' '}
              <i>side</i>, each with ✓ when your review agrees, ✗ when it does not, · when there is nothing to compare (verdict{' '}
              <i>unsure</i> or none; touch only for a <i>middle legs</i> verdict, with touches yes / graze = touch, no = no touch;
              side against <i>which leg</i>). <i>in-sample</i>: the model was trained on this event, so a disagreement means
              less. On events without a verdict the calls stay hidden, so they do not steer you; <i>show model before review</i>{' '}
              shows them anyway. Two selections use them: <i>disagreements with the model</i> (reviewed events where a call
              disagrees, filter by call, the model's most confident first: to check your label or find where it is wrong) and{' '}
              <i>difficult for the model</i> (p_middle near its threshold, or a rejection with p_touch near its threshold; sampled
              with the seed as the other selections).
            </li>
            <li>
              <b>deepethogram bouts missed by the detector</b> (selection; <code>model/deg_missed_queue.csv</code>, the whole file
              in its order): bouts deepethogram labelled that the detector did not find. They are not detector events: no
              strokes, trace or p (shown as —), leg <i>both</i>. The event line says why the detector missed the bout and names
              the deepethogram clip and the bout's frames, which place it in the movie when the file has them. Verdicts are saved
              as for any event.
            </li>
            <li>
              <b>Detector v1 / v2</b>: since 2026-12-17 a looser detector (v2) adds events after v1&apos;s (v1&apos;s numbers are
              unchanged). The <i>det</i> column and the event line say which found the event; the <i>detector</i> select keeps
              v1 or v2 only in every selection (not the deepethogram bouts). Calls the model has not made yet (the touch calls
              of v2 events for a while) show <b>—</b>: never counted as <i>no</i>, nor compared with your label.
            </li>
            <li>
              Long queues (more than 600 events, e.g. the ~16,000 <i>difficult</i> ones with a large size) draw only the rows
              in view of the table; scroll, ← → and the column sorts work on the whole queue.
            </li>
          </ul>
        </Section>

        <Section id="help-leg-events" title="Leg events">
          <ul>
            <li>
              The leg-kick events of one fly, one by one, as the PE tab does for PE bursts: <i>Fly</i> lists every fly with
              leg events (any experiment; the loaded experiment&apos;s first). The bar is the Ethograms tab&apos;s (◀ ▶,{' '}
              <Key>,</Key> / <Key>.</Key>, Supercut <Key>a</Key>, classified / all events, only rejections, only
              touches); a click on a row of the table opens an event.
            </li>
            <li>
              The open event plays in its card (clip looped ± the seconds chosen, its calls with p and threshold, pose
              contact, the owner&apos;s label); the three lights above it are lit while the clip is inside the event.{' '}
              <i>Open in Ethograms ↗</i> opens the fly in the Ethograms tab at the event (loading its experiment).
            </li>
          </ul>
        </Section>

        <Section id="help-flight" title="Flight">
          <p>
            Labelling of <b>flight / jump candidates</b>, the training data of a flight detector. The candidate finder of the
            analysis repository writes per fly <code>candidates/&lt;fly&gt;.csv</code> and <code>traces/&lt;fly&gt;.feather</code>,
            and a review order, <code>queue.csv</code>, in <code>$FLIGHT_DIR</code>. As in the Leg movements tab, no experiment
            needs to be loaded: each candidate plays in its fly's movie, its chunk encoded on demand when the movie is partial, and
            candidates without video are stepped over (see <a href="#help-clip-encoding">Leg movements</a>).
          </p>
          <ul>
            <li>
              <b>Top card:</b> <i>Candidates</i>: the <i>review queue (queue.csv)</i>, a <i>random sample of every fly</i> (size and
              seed: the same ones give the same candidates) or <i>one fly</i> (in time order); <i>type</i> keeps one candidate type.
              Candidates already reviewed come first. Playback <i>speed</i> (0.1×, 0.25× by default, 0.5×, 1×), seconds shown
              before / after, loop, <i>◀ frame</i> / <i>frame ▶</i> (one movie frame, also <Key>,</Key> / <Key>.</Key>), and when to
              go to the <i>next</i> candidate. <i>?</i> shows the short help of the verdicts. <i>⤓ reviews (csv)</i> downloads every
              review with the candidate's numbers.
            </li>
            <li>
              <b>Movie, clip bar and traces:</b> the clip bar under the movie spans the loop, with the candidate shaded and the time /
              frame from its start; click or drag it to seek. The traces: speed (body lengths / s), wing separation and lateral
              extent (body lengths; folded wings ≈ 0.3, dashed), the wings' pose scores; shaded candidate, playhead, click to seek.
            </li>
            <li>
              <b>Review:</b> <i>flight</i> (takes off and flies), <i>jump</i> (leaves the ground without sustained flight),{' '}
              <i>aborted flight</i> (wings open / take-off posture but does not leave, or lands right away in place), <i>wing
              display</i> (wings opened for another reason: threat, scissoring), <i>walk / run</i> (no take-off),{' '}
              <i>pose error</i> (nothing happens: pose / tracking glitch), <i>other</i>, <i>unsure</i>, <i>groom</i> (9: grooming, wing cleaning, no take-off), <i>tumbling</i> (t: the fly tumbles / rolls over or falls, loses footing, no take-off); <i>displaced</i> yes / no;{' '}
              <i>partner contact</i> yes / no / no other fly; notes. Every change is saved at once
              (<code>flight_annotations.db</code>, next to <code>leg_annotations.db</code>), with your user name.
            </li>
          </ul>
        </Section>

        <Section id="help-ethogram" title="Ethograms">
          <p>
            Shows one fly's behaviour over the whole experiment, below a movie of the fly.
            The cursor, the movie and the fly's row of the tracking table stay in sync.
          </p>
          <ul>
            <li>Choose the fly in the list, with ◀ ▶, or with <Key>↑</Key>/<Key>↓</Key>. Flies without an ethogram are marked.</li>
            <li>
              One row per behavior: walk, groom, feed, inactive + micromovement and inactive
              (<i>inactive + PE</i> and <i>inactive + rejection</i> count as inactive; unclassified
              seconds are left blank). Zoomed out, the shade of a row is the share of time spent in
              that behavior, so even a single second shows faintly; zoomed in, each second is a block.
              The % next to each behavior is its share of the visible window. Hover for the bout under
              the pointer (start, end, duration, score).
            </li>
            <li>
              Arena flies (marked <i>(activity)</i> in the list) show only two rows, <b>active</b> and{' '}
              <b>inactive</b>, made by the <i>sleep_centroid.nf</i> pipeline: a second is inactive when the
              fly's centroid barely moved since the previous one. Their sleep bouts (5 min inactive) come
              from the same pipeline, and they show even without a movie. Arena flies it has not processed
              yet show their behavior ethogram.
            </li>
            <li>
              Zoom with the wheel, the window buttons (1 min … 6 h, All), <Key>+</Key>/<Key>−</Key> or a
              double click; pan by dragging, Shift+wheel, or by dragging the window on the
              <i>Whole recording</i> strip. The window keeps its width while the movie plays, when
              you jump and when you switch flies.
            </li>
            <li>Click the ethogram or use <Key>←</Key>/<Key>→</Key> to move the cursor.</li>
            <li>◀ ▶ next to a behavior jump to the start of its previous / next bout; <i>skip bouts under</i> ignores shorter ones.</li>
            <li><i>follow playback</i> moves the window along with the playing movie; <i>shade by score</i> fades seconds the classifier was less sure about.</li>
            <li><i>Go to</i> jumps to a frame number or a ZT time.</li>
            <li><i>Open frame in viewer</i> shows the cursor's frame in the Group viewer; <i>Open frame in Pose</i> shows this fly's pose at that frame in the Pose tab.</li>
            <li><b>← sleep bout / sleep bout →</b> jump between sleep bouts.</li>
          </ul>

          <h3>Make movie</h3>
          <ul>
            <li>
              <b>🎬 Make movie</b> makes, on the server, a movie of this fly over the window shown, or over the
              selection when there is one (<Key>Shift</Key>+drag), up to 6 h at once. It is made from the fly&apos;s
              single-fly crop (<code>flyhostel/single_animal</code>, the video the pose and the behaviours come from;
              the arena view shows the fly too small to tell grooming from feeding), with the fly&apos;s number, the
              speed, the behaviour of each second, ZT, the frame number and the stretch&apos;s ethogram written on it.
              It works also for flies without a movie of their own.
            </li>
            <li>
              <i>speed</i>: <i>auto</i> is the slowest of 1×, 2×, 4× … 128× giving at most 5 min of video. Progress shows
              next to the button and in the console (a 5 min stretch at 1× takes 1–2 min).
            </li>
            <li>
              The movie then plays beside the ethogram (above it on a phone) instead of the fly&apos;s HLS movie: the
              ethogram&apos;s cursor follows the video, a click on the ethogram moves the video there, and the
              behaviour of the cursor&apos;s second shows under the video. ✕ closes it; ⤓ downloads it.
            </li>
            <li>
              Movies are kept on the server for 3 days (<code>ETHOGRAM_MOVIE_MAX_AGE_H</code>), at most 5 GB in all,
              and listed as buttons next to <i>Make movie</i>; asking again for the same stretch and speed reuses one.
            </li>
          </ul>

          <h3>Leg events (the leg-kick supercut)</h3>
          <ul>
            <li>
              The <i>Leg events</i> strip under the ethogram marks every middle-leg event of the fly as a keypoint:{' '}
              <b style={{ color: '#009E73' }}>green</b> when the classifier calls it a rejection, grey when not, hollow when
              the classifier did not score it; <b style={{ color: '#E69F00' }}>▲</b> on top = the fly&apos;s leg touches the
              partner, <b style={{ color: '#CC79A7' }}>▼</b> below = the partner touches the fly; a dot = reviewed in the Leg
              movements tab. Hover one for its calls; small ticks on <i>Whole recording</i> show where they are.
            </li>
            <li>
              The bar above the ethogram switches between them: ◀ ▶ (<Key>,</Key> / <Key>.</Key>) move the cursor and the
              fly&apos;s movie to the previous / next event from the cursor (from the open one while its card is up). <i>only rejections</i>, <i>only touches</i> (the leg touches
              the partner / the partner touches the fly / either) and <i>classified events</i> or <i>all detector
              events</i> choose which are shown (the others are faint on the strip), and so does <i>detectors v1 + v2 / v1
              only / v2 only</i> (the detector that found the event, also named on the event&apos;s card and in its tooltip);
              a click on a keypoint opens it. A call not made yet (the touch calls of v2 events for a while) shows —.
            </li>
            <li>
              Above the video three lights give the calls of the event at the cursor: <b>Rejection</b>,{' '}
              <b>Focal touches partner</b>, <b>Partner touches focal</b>; lit (in the colour of the strip) = yes, dim = no,
              dashed = no call. They follow the cursor while you scrub or play: off between events (&quot;no leg event at
              this frame&quot;).
            </li>
            <li>
              With <i>confidence</i> ticked, three lanes under the strip show each event&apos;s probability of the three
              calls as a bar (in the call&apos;s colour when it says yes, grey when not) and the call&apos;s threshold as a
              dashed line. The event at the cursor has its bar outlined in blue at its own height and a blue mark under the
              lane: a bar reaching the dashed line is always the event&apos;s p. Hover or click them as the strip.
            </li>
            <li>
              The <b>PE</b> track (box <i>PE</i> in the ethogram&apos;s toolbar, when the fly has PE data) shows the PE
              tab&apos;s bursts on top (stronger when the burst holds a PE bout) and its PE bouts below (lighter: PE near
              food); hover one for its numbers.
            </li>
            <li>
              <b>▣ Event card</b> (off by default, remembered by this browser) opens the event in a card in place of the
              movie, as in the Leg movements tab: looped over the event ± the seconds
              chosen, at the speed chosen, the event shaded on the bar under the video (a chunk not in a partial movie is
              encoded first: &quot;encoding this clip…&quot;). The ethogram&apos;s cursor follows it. Beside it: the middle leg
              used (left / right / both), rejection, the leg touching the partner and the partner touching the fly, each
              with its probability, threshold and call (— when there is none), the pose contact in the 2 s before, during
              and the 2 s after the event (<code>contact_timing.csv</code>: yes from 2 frames; — while it is not computed),
              and the owner&apos;s label when the event was reviewed. ✕ closes the card (Event card off) and goes back to the
              movie. The same card is the <i>Leg events</i> tab&apos;s.
            </li>
            <li>
              <b>▶▶ Supercut</b> (<Key>a</Key>) plays the events shown one after the other, each once, and fast-forwards
              between them (120×, at most 2.5 s): the cursor sweeps the ethogram to the next one.
            </li>
          </ul>

          <h3>Flight</h3>
          <ul>
            <li>
              The <i>Flight</i> lane under the leg events shows the flight classifier&apos;s calls of the fly&apos;s flight
              candidates (<code>predictions_all12X.csv</code>, the 12X recordings with pose and FlyHostel2_18X_2026-12-02):{' '}
              <b style={{ color: '#0072B2' }}>blue</b> = airborne (flight or jump),{' '}
              <b style={{ color: '#D55E00' }}>vermillion</b> = tumbling (slips while climbing the glass); rest calls are
              hidden, except those labelled in the Flight tab (hollow grey). A dot on top = labelled in the Flight tab. Blue
              ticks on <i>Whole recording</i> show the airborne calls.
            </li>
            <li>
              Hover a mark for the call, p airborne / p tumbling / p rest, start – end (ZT, to the hundredth of a second),
              the candidate type and the owner&apos;s label (&quot;p out of fold&quot;: labelled before the predictions were
              written, so the model did not see it when predicting it). A click (a tap on a phone) moves the cursor and the
              movie there and the bar above the ethogram gives the same details.
            </li>
            <li>
              ◀ ▶ in the <i>Flight</i> bar (<Key>Shift</Key>+<Key>F</Key> / <Key>F</Key>) go to the previous / next
              airborne call; the select next to them steps through tumbling calls, or both, instead. The box <i>Flight</i>{' '}
              hides the lane.
            </li>
          </ul>

          <h3>Sleep bout videos</h3>
          <ul>
            <li><i>Capture sleep bout video</i> downloads the bout under the cursor, or the next one if the fly is awake.</li>
            <li><i>Capture all sleep bouts</i> makes one video per bout of the fly. Progress shows in the console.</li>
            <li>
              With <i>save on server</i>, videos are written to{' '}
              <code>&lt;experiment&gt;/flyhostel/videos/&lt;fly&gt;/</code> instead of being
              downloaded. Saved videos appear as buttons that jump to each bout.
            </li>
          </ul>

          <h3>DEG labels (training data for the behavior classifier)</h3>
          <ul>
            <li>
              The <i>DEG labels</i> strip under the ethogram shows the fly's labels in its deepethogram
              project (<code>FlyHostel_deepethogram</code> for 150 fps recordings, <code>…_47fps</code>{' '}
              otherwise), the labels the classifier is trained on. Yellow = a second whose frames carry
              different labels (e.g. labelled frame by frame in the DEG GUI). A black edge marks the
              stretches whose DEG video is already made, ready for labelling without waiting.
            </li>
            <li>
              Select seconds with <Key>Shift</Key>+drag on the ethogram, or with <Key>[</Key>/<Key>]</Key>{' '}
              at the cursor; without a selection the buttons and keys label the cursor's second. A preset
              (keys <Key>1</Key> <i>walk</i>, <Key>2</Key> <i>groom</i>, <Key>3</Key> <i>feed</i>,{' '}
              <Key>4</Key> <i>inactive + micromovement</i>, <Key>5</Key> <i>inactive</i>,{' '}
              <Key>6</Key> <i>inactive + PE</i>, <Key>0</Key> <i>background</i>) or a custom set of columns is set to 1 and
              every other column to 0 for all frames of those seconds; <i>None (remove)</i>{' '}
              (<Key>Delete</Key>) sets them back to not labelled (-1), removing whatever was written there.
            </li>
            <li>
              <b>● Label while moving</b> gives every second the cursor enters (playing the movie, <Key>←</Key>/<Key>→</Key>)
              the last label applied, shown next to the buttons; a label key switches it on the fly. With{' '}
              <i>None</i> as the last label, it removes the labels of the seconds it passes instead. A jump of up to 10 s
              forward (fast playback, Shift+<Key>→</Key>) also labels the seconds in between; clicking elsewhere labels only the
              second reached. <b>■ Stop labelling</b> turns it off (so does switching fly).
            </li>
            <li>
              <b>↶ Undo</b> (<Key>Ctrl</Key>+<Key>Z</Key>) restores the frames the last label applied had
              replaced (hover the button to see which); press it again to go further back. Each label
              applied is one step; with <i>Label while moving</i>, everything painted with a label is
              part of that label's step, so one undo removes the whole stretch (and stops labelling while
              moving). Undo is kept by the server until it restarts, and refuses when those frames were
              changed elsewhere (e.g. in the deepethogram GUI) since. A DEG folder made for a label stays,
              with its frames back to not labelled.
              <b>↷ Redo</b> (<Key>Ctrl</Key>+<Key>Y</Key> or <Key>Ctrl</Key>+<Key>Shift</Key>+<Key>Z</Key>)
              writes the last undone step again, until a new label is applied.
            </li>
            <li>
              <b>Make DEG videos</b> of the cursor's chunk and the next <i>N</i> chunks (<b>after ▶</b>) or the
              previous <i>N</i> (<b>◀ before</b>) prepares their DEG video folders ahead (~30 s each, progress in
              the console), so labelling there does not wait. Chunks already made, or without a video of the fly, are skipped.
            </li>
            <li>
              Labels go to <code>&lt;chunk&gt;_labels.csv</code> of the fly's video folder of each chunk
              (<code>DATA/&lt;experiment&gt;_&lt;chunk&gt;_&lt;local identity&gt;/</code>). A chunk without
              folder gets one made with deepethogram from its single-animal video, which takes ~30 s;
              its progress shows in the console, and the labels are written when it is done.
            </li>
          </ul>
        </Section>

        <Section id="help-ethoscope" title="Ethoscope">
          <p>
            Sleep of the experiment's flies in the ethoscope they lived in before the FlyHostel,
            scored as in FSLRetho. The tab is grayed out when no fly of the experiment has an
            ethoscope run, neither here nor on cv1 (where the ethoscopes save their results).
          </p>
          <ul>
            <li>
              Each fly's run is found from its metadata row: <i>machine_name</i>, <i>date</i> (the last
              run that machine started on that day) and <i>region_id</i> (its ROI). Flies without a run
              are listed with the reason.
            </li>
            <li>
              A run that is only on cv1 is listed with its size and a <b>Download from cv1</b> button,
              which copies it into the server's ethoscope results (progress in the console); the
              traces appear once it is copied. A run still being written is copied as it is at
              that moment.
            </li>
            <li>
              Sleep = not moving for at least 5 min (max velocity detector in 10 s windows, movement
              threshold 0.0048, movement ignored 6 s after an interaction). <i>Scoring ▾</i> changes these;
              <i>FSLRetho defaults</i> restores them.
            </li>
            <li>
              Time is ZT (hours since ZT0 of the day the run started, from <i>reference_hour</i>). Dark
              phases of LD are shaded.
            </li>
            <li>
              <i>Flies from</i>: <i>This experiment</i>, the <i>Whole ethoscope run</i> (every ROI of the runs these
              flies were in) or the <i>Same-date batch</i> (every ROI of every ethoscope run started on the same date).
              The other flies are named after their machine and ROI (dashed chips); their genotype, sex, ZT0 and when they
              went into a FlyHostel come from the metadata sheets when listed there. The first time, scoring a whole run
              takes about a minute (every ROI is read from disk).
            </li>
            <li>
              <b>Snapshots</b>: the ethoscope saves a picture of the whole frame every ~5 min. With
              <i> Snapshots on hover</i> (above the chart) the one nearest the pointer is shown cropped to the
              fly's tube (<i>Each fly</i>: the row's fly; <i>Average</i>: the first 6 ticked flies). A click on the
              chart opens it in the <b>Snapshots</b> card below (▸ / ▾ folds it): <i>Whole frame</i> (the fly's
              tube outlined) or <i>Fly's ROI</i>, ◀ ▶ or ← → step one snapshot, −1 h / +1 h or Shift+← →
              twelve, the slider any; the fly's state at that time (asleep / awake) is shown and its time
              is marked on the chart. Snapshots after the fly went into the FlyHostel show an empty tube.
            </li>
            <li>
              <i>Each fly</i>: one row per fly, % of time asleep per bin. <i>Average</i>: mean ± SEM of the
              ticked flies, optionally one line per genotype or sex. Tick flies one by one, or use
              <i>all</i>, <i>none</i>, <i>only &lt;genotype&gt;</i>.
            </li>
            <li>
              Each trace stops when the fly went into the FlyHostel (<i>flyhostel_date</i> + <i>flyhostel_time</i>)
              and at its last movement before that: the ethoscope goes on recording the empty tube,
              which would score as sleep. <i>Cut at the end</i> in the table says how much was left out.
            </li>
            <li><i>CSV</i> downloads the fraction asleep per bin of the ticked flies.</li>
          </ul>
        </Section>

        <Section id="help-qc" title="QC">
          <p>
            How many frames of the loaded experiment do <b>not</b> track the expected number of
            flies. A frame is ok when the tracking table (<code>IDENTITY</code>, or{' '}
            <code>IDENTITY_VAL</code> with <i>Validated tracking</i>) has exactly one row per fly,
            each with its own non-zero identity. With a single fly, identity 0 is the fly
            (flyhostel's convention), so one row of any identity is ok. Every recorded frame between the first and the
            last tracked chunk is checked, so frames without any row count too. The first visit
            for an experiment (and table) reads the whole table in the background (~0.1 s per
            chunk, progress in the console); the result is kept until the database changes, and{' '}
            <i>Recompute</i> reads it again.
          </p>
          <ul>
            <li><b>Unidentified</b> (groups only): a fly is there but has identity 0.</li>
            <li><b>Not detected</b>: fewer flies than expected and none without identity.</li>
            <li><b>Other</b>: extra rows, or the same identity twice.</li>
          </ul>
          <p>
            The chart shows the share of bad frames per chunk (the strip below it: per 10 s).
            A red ▲ marks a chunk boundary where a fly is not identified on the last frame of
            one chunk or on the first frame of the next: the concatenation links identities
            across chunks through those frames, so a fly missed there can leave later chunks
            without its identity (<i>unidentified</i>) or, with a single fly, without its rows. The <i>Chunks</i> table lists the
            chunks with problems, how many flies are identified on their first / last frame and
            the CONCATENATION rows flagged as broken. Click a bar, a strip bin, a chunk or a frame
            number to open it in the Group viewer.
          </p>
          <h3>Identity swaps</h3>
          <p>
            Places where a fly's identity may have jumped onto another fly's track, to look at (nothing
            is corrected: a fly can really run or jump there). Press <i>Check swaps</i>: a background job
            follows every fly frame by frame (minutes; up to ~8 min for 12 flies over two days on a cold
            disk) and the result is kept until the database changes. <i>Tracking</i> picks the table:
            <i>machine</i> (<code>ROI_0</code> + <code>IDENTITY</code>, flies are the local identities of each
            chunk, linked across chunks by <code>CONCATENATION</code>) or <i>validated</i>
            (<code>ROI_0_VAL</code> + <code>IDENTITY_VAL</code>, when the experiment has them). Each fly's
            position is compared with its own last position and with where the other flies were then
            (also across a few frames where it was not detected, e.g. a crossing). Types:
          </p>
          <ul>
            <li><b>Exchange</b>: two flies swapped places, each identity continues where the other one was.</li>
            <li><b>Takeover</b>: an identity jumped to where another fly was, and that fly is gone (missing, or
              moved away); <i>?</i> = a detection without identity.</li>
            <li><b>Onto</b>: an identity jumped onto another fly that is still detected there.</li>
          </ul>
          <p>
            Jumps of the same two flies less than 1 s apart make one event; ↺ marks identities that went back
            and forth and ended where they started (ranked lower), ⨯ a close encounter. The <i>score</i> (0–1)
            grows with how close the identity lands to the other fly's place and how big the jump is, and drops
            with the time the fly was not seen: on frames people saved in the Annotate tab, events of score ≥ 0.3
            were real identity jumps 99 % of the time. <i>Thresholds</i> changes the rules (in fly body lengths),{' '}
            <i>CSV</i> downloads every event. Click <i>viewer</i> to open the frame before the jump in the Group
            viewer, or <i>annotate</i> to open it in the Annotate tab.
          </p>
          <h3>Pose</h3>
          <p>
            Below, the quality of each fly's pose (SLEAP), read from its pose file
            (<code>motionmapper/NN/pose_raw/…h5</code>) in the background the first time (~20 s per
            fly; a missing pose file is compiled from the chunks only when you press{' '}
            <i>Recompute pose QC</i>, which takes minutes). Per frame:
          </p>
          <ul>
            <li><b>Body parts detected</b>: how many of the 12 scored parts SLEAP found (confidence ≥ 0.2). The leg joints (<code>*LJ</code>, <code>*RJ</code>) are shown but not scored.</li>
            <li><b>Confidence</b>: the mean confidence of the parts found.</li>
            <li><b>Pose score</b>: the sum of the confidences of the parts found (SLEAP's instance score) divided by 12, so 1 = every part found with full confidence. Frames below 0.5 count as <i>poor</i> and are drawn in red.</li>
          </ul>
          <p>
            Click a fly in the table to show its charts: per-chunk means of the three measures
            (the strips below them: per 10 s), how often each body part is detected per chunk,
            the distributions per frame and the worst 10 s bins. Clicking any of them opens that
            frame of the fly in the Pose tab. The proboscis is normally retracted, so it is
            rarely detected.
          </p>
        </Section>

        <Section id="help-annotate" title="Annotate">
          <p className="help-note">
            New to the tab? The <button className="help-link" onClick={() => document.getElementById('help-videos')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Annotate
            tab video</button> (8½ min, under Video tutorials) shows boxes, tracks, copying, problem regions, tags, the
            integration checks and the pre-download.
          </p>
          <p>
            Validation of multi-fly experiments with boxes, in place of CVAT (which stays available). Each fly gets one box
            labelled with its <b>local identity</b> (1…N, the labels of the CVAT tasks). The list holds the failed scenes of the
            validation pipeline (<code>flyhostel/validation/scene_qc.csv</code>, the same as vsc-scripts' manual/validation/main.sh makes); the QC tab is not used.
            It also holds the <b>chunk boundaries</b> (⇄) the integration may link wrongly. The integration gives a fly
            the same identity in the next chunk by taking, in the first frame of that chunk, the fly nearest to where it
            was in the last frame. A boundary is listed when a fly is missing on either side, the nearest one is more than
            30 px away, or another fly is less than 50 px further away. Check that each fly keeps its label across it;
            a boundary already in a scene adds its reason there.
            Scenes marked <b>◆ easy</b> (filter <b>◆ Easy</b>: those not saved yet) are ones the continuity proposal should resolve
            alone. Starting from the last frame before the scene where idtrackerai identified every fly, each fly is followed by
            position. Wherever idtrackerai identified a fly, the two agree, and the only flies missing sit at a notch, where
            their box is kept. Check the "!" boxes at the notches, then Enter through the frames. On the 12X experiment, 96 % of
            the frames of such scenes came out entirely right. They are found in the background the first time the list is
            opened, which takes minutes (the header shows the progress), and are found again when the tracking or scene_qc.csv
            changes. The <b>Easy</b> choice in the toolbar says how: <i>Rules</i> (what is described above) or <i>Learned</i>,
            a model trained on the frames people saved in the validated experiments, which scores each scene from what the
            tracker did in it (closest flies, merged blobs, flies kept undetected…): on 12X experiments it left out of its
            training it marked 68 % of the scenes easy with the identities right in 99 % of them (the rules: 46 % and 96 %).
            With <b>Split merged flies</b> (below) the easy scenes are those of the split proposals: searched and scored on
            their own, with a model of their own (70 % of the scenes, identities right in 99.7 %). A scene where two split flies
            may have swapped is never easy, by Rules or Learned.
            The header says which one the ◆ come from; the choice is kept in this browser.
            The top of the list says, in ZT, what the scene proposer <b>looked at</b> (the tracking data it read), where its
            scenes start and end, and what is <b>tracked</b> and <b>recorded</b>; it warns in red when chunks were tracked after
            the scenes were made (Prepare scenes again) or when idtrackerai stopped before the end of the recording.
            An experiment without scene_qc.csv gets it from <b>Prepare scenes</b>: make-identogram and auto-annotate-qc run in
            the background (follow them in the console; long on many flies), then the list fills. Each experiment prepares on
            its own: while one prepares (its button reads <i>Preparing scenes…</i>), load another and press Prepare scenes there
            too; the button names the others still preparing (<i>Also preparing</i>, a link opens one).
          </p>
          <p>
            <b>Prepare scenes</b> card (under the frame and its boxes, ▸ / ▾ folds it): every experiment of more than one animal
            that has no scenes yet and is not validated, newest first, each with its own <b>Prepare scenes</b> button, so you can start them
            without loading them. Only the button pressed is grayed while its experiment prepares; the row shows how far it is, or why it
            failed. A few prepare at the same time and the others wait their turn. An experiment leaves the list
            when its scenes are ready. <b>Find</b> and <b>Animals</b> narrow the list.
          </p>
          <p>
            <b>Validation queue</b> (the card under Prepare scenes, ▸ / ▾ folds it): the analyzed experiments (a database in
            index.txt) without the validated tables (ROI_0_VAL, IDENTITY_VAL and CONCATENATION_VAL), with your progress:
            <b> In progress</b> (you saved frames of it, scenes are left; the one you worked on last first), <b>To do</b>
            (scenes ready, nothing saved by you; oldest first), <b>Needs Prepare scenes</b> (no scene_qc.csv yet; shown with
            the box of that name) and <b>Annotated</b> (every scene saved: Integrate and Write validated tables are left; once
            written it leaves the queue). <b>Open next</b> loads the first one in progress or to do; <b>Open</b> loads that one,
            both staying in this tab. <b>Publish</b> puts it on the Drive exchange for the annotators without loading it (a minimal bundle, or the whole
            folder when <i>Whole experiment</i> is ticked in the Drive exchange tab; <i>Publish again</i> sends only what changed),
            and the Drive column says when it was published. Publishing sends the scenes of scene_qc.csv as they are: when the
            tracking was redone after they were made, it asks first (Prepare scenes again to send current ones). <b>Hide</b> takes one out of your queue (the Hidden box shows them again). Groups only
            leaves out experiments of one fly. <b>Order</b>: the queue order above, <i>Oldest first</i> or <i>Newest first</i>
            (recording date); a click on a column header sorts by it, a second click reverses it. Open next follows the order shown. Hovering a row shows its metadata (genotypes, sex, light cycle, arena and
            the other columns that vary in the metadata sheets, with the number of flies of each value). Scenes done counts the scenes of scene_qc.csv whose frames are all saved, not
            the chunk boundaries; your frames are the ones saved under your name (the login, else the Drive exchange name).
          </p>
          <p>
            <b>Labels of whole fragments.</b> Some labels are given to an idtrackerai fragment as a whole, without a box: a box
            you save always wins over them, here and in Integrate. <b>⇄ swap</b>: when your labels exchange two flies' names
            in a chunk, the fragment that lost its name gets the freed one. <b>⚙ solver</b> (tick <b>Fragment solver</b> under
            the scenes' header, then <b>⚙ Run solver</b>; the tab's ZT range, or every chunk with scenes): every fragment
            followed by motion; those it is sure of where idtrackerai has no say or agrees get a label, with the margin in px
            (how much worse the next best answer is). It never overrules idtrackerai: where idtrackerai disagrees it asks.
            <b>Decisions (N)</b> shows those questions one at a time: the fragment where it starts and each candidate fly where
            it was last seen; a click (or 1–3) gives it that fly (<b>✓ decision</b>, above solver and swap labels), S skips,
            Open frame opens it in the editor. The <b>Fragment labels</b> line lists the batches; ↶ undoes one. A batch whose labels no longer count (withdrawn or replaced by a later batch, or overridden by boxes you saved on the fragment) is greyed with ✓ and “resolved”; its tooltip says why. Scenes in which
            no fragment starts or ends (≡) count as done: nothing in them can change a fly's name.
          </p>
          <p>
            <b>Boxes left behind.</b> When boxes are copied into many frames and a fly walks off meanwhile, its box stays where
            it was, empty, while the tracker has the fly elsewhere without a name. The orange line above the scenes says in how
            many saved frames that is so; <b>Repair…</b> lists the stretches (5 frames or more). For each: look at the frame
            before and the frame after it, tick <b>I checked frame …</b> under both when each name is on the right fly (where
            no complete frame was saved at one side, the names there are followed from the other one or guessed, and can be
            changed in the list), then <b>Preview the repair</b> shows every frame that would change: dashed where the box was
            left, thick where it goes (slider, ← →, ▶ Play). Nothing is saved before <b>Accept</b>; <b>Do not change
            anything</b> leaves it all as it was. When the two frames give different names nothing is repaired: one of them is
            wrong, or the flies swapped in between (<b>Open in editor</b> takes you there; what you ticked is kept). A stretch
            ends where the fly cannot be followed safely: another fly close by, two flies in one blob, a jump, a new
            idtrackerai fragment, one of your tags. Only the boxes left behind move: a box on another fly or one you drew in
            that frame only stays as you saved it, and the preview says so. <b>↶ Undo</b> under <b>Repairs</b> puts the whole
            stretch back in one step (frames you saved again since are kept).
          </p>
          <p>
            <b>Accept easy…</b> (next to the ◆ count) saves the proposals of easy scenes in one go, after you review them: the
            list shows each easy scene not saved yet with a thumbnail, its ZT, the frames it would save and why it is easy
            (its score with <i>Learned</i>; <i>score ≥</i> ticks only those above a value). All are ticked; untick any you want
            to do by hand. A click on a row previews it: the frame with the boxes it would be saved with (amber: to look at),
            a slider through its frames, and <b>Open in editor</b>. <b>Accept N scenes…</b> asks once with the number of
            frames, then saves on the server, scene by scene (the bar and the console follow it; <b>■ Stop</b> keeps what is
            saved). Frames already saved by anyone are skipped. The frames are saved under your name with the proposal you
            use (Continuity v1 / v2, merged flies split or not: the preview shows the same boxes); the log of each says
            "accepted easy scene, continuity2, learned 0.97, batch N" ("continuity2 split" with merged flies split), so they
            can be found later. <b>Accepted batches</b> lists them: <b>Undo</b> unsaves the frames of a batch still as they
            were accepted (frames you saved again since are kept).
          </p>
          <p>
            A frame not saved yet opens with the <b>continuity proposal</b>: one box around each tracked blob, its identity
            followed by position from the last frame saved before it in the chunk (else from the last frame before the
            scene where idtrackerai identified every fly), not idtrackerai's identity, which flips between close flies.
            When a fly was detected twice on the same spot, the second detection is ignored, so that it does not take the
            place of a fly that is missing.
            A fly no longer detected at a notch (the image is distorted there) keeps a box where it was last seen. Boxes
            whose identity differs from idtrackerai's, kept at a notch or with another fly almost as close carry a yellow
            <b>!</b>; flies lost elsewhere are listed above the labels (⚑). The header shows the frame it started from.
            Without such a frame in the chunk the frame opens with idtrackerai's proposal (its local identities, dashed
            <b>?</b> = no identity); the <b>Continuity</b> and <b>idtrackerai boxes</b> buttons give either again.
            When idtrackerai is right from here on, <b>idtrackerai → end</b> (<b>Shift+T</b>) puts its boxes (as the
            idtrackerai boxes button gives them, with the labels you gave their fragments in the frames saved before) on
            every frame after the open one up to the end of the scene and saves them. It asks first, saying how many frames
            it writes and how many of them are already saved (those are overwritten); the open frame and the ones before it
            are not changed. <b>↶ Undo idtrackerai</b> (or <b>Ctrl+Z</b> with nothing left to undo in the frame) takes it
            back: each frame not saved again since returns to what it was.
            The <b>Proposal</b> choice in the toolbar picks the tracker of the continuity proposal (kept in this browser):
            <i>Continuity v2</i>, with <b>Split merged flies</b> ticked, is the default. <i>Continuity v1</i> (the default
            before) keeps an undetected fly only at a notch; <i>Continuity v2</i> keeps every fly not detected
            where it was last seen (two touching flies are often not segmented), pairs a fly that reappears further away,
            and follows idtrackerai's fragments through crossings. On the validated 12X experiments v2 needed 40 % fewer
            edits. The header shows "continuity v2 proposal" for its frames. A browser where v1 was chosen, or splitting
            turned off, keeps that choice: a ⚠ next to it says so, and <b>Use the default</b> goes back.
            <b> Split merged flies</b> (next to it, with Continuity v2 only; on unless you untick it, kept in this browser) is
            for two touching flies detected as one blob. Without it, the proposal puts one fly on the whole blob and the other
            where it was last seen. With it, a blob much larger than the others ({'≥'} 1.6 times) next to where a fly was just
            lost is cut in two boxes, one per fly; both carry the yellow <b>!</b>. From frame to frame each fly gets the half that keeps
            its path smooth, also when the pair turns. Where the paths are not smooth, or the other way round fits nearly as
            well, the frame says so, e.g. <i>10 and 11 may have swapped after being split</i>: J stops there, it is the first
            region of <b>Where to look</b>, and Accept easy does not save the scene. Compare the two flies with the frames
            before and after, also after they part. <b>Save all</b> (<Key>Ctrl</Key>+<Key>S</Key>) saves
            a scene up to the first such frame you have not looked at. That frame and <b>every frame after it wait</b>, also
            the ones you opened without changing them, the scenes you opened that overlap or follow it, and later ones
            whose flies are followed from there. The other scenes are saved. The list above the image has one line per
            frame to check, with the flies, the reason and the frames that wait for it. Click it to open the frame, fix it if
            needed, then save it (<Key>Enter</Key> or Save all). The frames after it are then proposed again from what you
            saved, so a correction reaches them, and the next Save all goes on up to the next possible swap. Opening the
            frame without saving it releases nothing. The list stays after a reload, in this browser; ✕ hides it until the
            next Save all. A frame you change by hand further on is saved as always. If its flies no longer fit once the
            swap before it is fixed, it is listed too: open it and save it again.  On the validated 12X experiments this halved the edits again. The blob's fragment goes with the box
            of the fly the tracker followed into it, so with <b>Carry labels</b> a label you change there reaches the next
            frames (the other box shows the fragment as <code>f65×</code>: it carries nothing). Frames, easy scenes,
            Accept easy and Pre-download all use the same choice. Since
            each frame starts from the one you saved before it, fixing a frame and pressing Enter carries the fix on. Fix what is wrong, then <Key>Enter</Key> saves the frame and opens the next one (<Key>Ctrl</Key>+<Key>S</Key>, <b>Save all</b>, stays here and saves this frame and every frame of each scene you opened in this session, as each would open: its proposal with the labels and tracks carried into it. Frames of scenes you never opened are left alone, and where split flies may have swapped, the frames wait until you have checked it). Closing or reloading the page while something is not saved yet makes the browser ask first. The experiment picker is grayed out while saves are on their way, and loading another experiment with annotations not saved yet asks first (they would be dropped).
            After a correction, the frames that follow from it are proposed again before they are shown: until then the frame says
            <i>Updating the boxes after frame N was saved…</i>, has no boxes, and Enter saves nothing there. If the boxes or the image
            cannot be read, the frame says why and <b>Retry</b> asks again. If a save fails, a message on the frame says so and
            your changes stay in this page (<i>● 1 other frame not saved</i>, next to the save status): Save all tries again.{' '}
            Edits are also saved when you leave the frame; a proposal you did not touch is not. Saved frames turn green in the
            strip above the image and count as validated.
          </p>
          <p>
            <b>Uncertain ▶</b> (<Key>J</Key>, with Continuity v2) opens the next frame of this scene where the proposal may be
            wrong and says why: a crossing, a fly lost or back, two flies merged in one blob, two split flies that may have swapped, a fly on a new idtrackerai
            fragment, more or fewer detections than the frame before. These frames are orange in the strip and the number
            on the button is how many are left ahead; with <b>Split merged flies</b> they are those of the split
            proposals. It only moves: <b>the frames passed over are not saved</b>, so they do not count as validated and the
            scene stays in To do. Integrate uses saved frames only: in the others a fly keeps the identity you gave to its
            idtrackerai fragment in a saved frame of the chunk, else idtrackerai's own, and a fly that was not detected is not added. Where those matter,
            save the frames (<Key>Enter</Key> one by one, or <b>Save all</b>, which saves every frame of the scenes you opened, the ones passed over
            included, up to a possible swap of split flies you have not checked). The frame that opens follows from the last frame saved before it, so a fix you save there goes on to
            the next ones. Your changes to the open frame are saved before moving, as with ▶. When none is left
            ahead it says so and stays in the scene.
          </p>
          <p>
            <b>Pre-download</b> (the card under the validation queue, ▸ / ▾ folds it) fetches every frame of the scenes into
            this browser, with its boxes, proposals (continuity, solver, idtrackerai) and the annotations saved so far, so
            ← / → and the scene steps then ask the server nothing: a frame opens in a few ms, also far from the server.
            <i>Scenes</i>: the ones listed (the To do / ◆ / ⚑ filter and the ZT range of the list) or all; whole chunks are
            fetched, the open frame's first. The server makes what it has not made yet (the frames of each chunk as a short
            H.264 video, ~20 kB a frame, sharper than the JPEGs the tab otherwise shows, and every frame's boxes); the bar
            shows frames, MB, time left and what the server has built. <b>■ Stop</b> stops; <b>Resume pre-download</b>
            fetches only what is missing; <b>Clear</b> deletes it from this browser. It stays after reloading the page.
            The boxes kept are those of the Proposal chosen (v1, v2, v2 with merged flies split): changing it fetches that one's boxes again (the
            images are shared). Saves still go to the server at once. A save that changes other frames (the continuity proposals after it,
            labels carried by fragment) makes those frames come from the server until, a few seconds later, the chunk's boxes are
            made and fetched again by themselves; another person's saves make their chunks be fetched again when the tab is
            opened. Writing the validated tables does not change the boxes: what was fetched is still used. The boxes fetched
            with v1.11.1 or before are made again once: press Pre-download again (about 2 minutes, the images stay). The images need a browser with WebCodecs (Chrome, Edge,
            recent Firefox / Safari); without it only the boxes are kept. <b>⇩ Preload scene</b> keeps the JPEGs of one
            scene for this session only.
          </p>
          <p>
            The <b>ZT</b> boxes above the scene list (from – to, hours with the “ZT0 at” hour, beyond 24 for the next
            days; either may stay empty) list only the scenes starting in that interval; ← / → and the scene steps then
            move through those only. ✕ clears it.
          </p>
          <p>
            <b>Propose (YOLO + solver)</b> gives the frames a better start: the same detections and identity solver as the CVAT
            pipeline (<code>predict --assign</code> and <code>complete</code>), run on the scenes. When the solver decides that
            idtrackerai swapped two flies, the swap is carried into the next scenes of the chunk. Boxes it is unsure of carry
            a <b>!</b> (yellow: check, red: decide yourself; the reason is in the boxes table) and the frames where a person
            must act are marked ⚑. <Key>G</Key> jumps to the next one (<Key>Shift</Key>+<Key>G</Key>: previous). Frames you saved are kept when proposing again, and their
            labels guide the solver.
          </p>
          <ul>
            <li>Press <b>N</b> (<b>New shape</b>) and drag on the image to draw a box of this frame only, or <b>Shift+N</b> (<b>New track</b>) for a box that stays in the next frames (marked ▸) until you hide it with <b>H</b> (<b>Hide track</b>; Del on a track's box does the same). A carried track box replaces the box with its local identity and the boxes it overlaps; on a frame you saved, the saved boxes stay: a box with the track's local identity joins the track, and if there is none the track's box is added. Press the same key again or Esc to cancel. Drag inside a box to move it; drag near its edges or corners to resize it. Drag outside the boxes to pan the frame; a click there deselects.</li>
            <li><Key>1</Key>…<Key>9</Key> (or <Key>Shift</Key>+<Key>1</Key>…<Key>9</Key>) label the selected box; <Key>Shift</Key>+<Key>0</Key> is 10 and <Key>Ctrl</Key>+<Key>Shift</Key>+<Key>1</Key>…<Key>9</Key> are 11…19 (two digits typed quickly also work with 10+ flies); a local identity already on another box swaps with it. <Key>U</Key> removes the label, <Key>Del</Key> the box.</li>
            <li><b>Identities</b> (<Key>I</Key>, on at first; <b>ID</b> on touch screens): every tracked dot is drawn in the colour of the fly the integration will give it, and its number is written next to it where no box of the frame says it. The number comes from the box holding the dot in this frame, else from the label a person gave the dot's idtrackerai fragment in another frame of the chunk (given in this session, or saved: the last frame before, else the first after), as the integration spreads each fragment's label over all its rows. A solid number is such a label; an outlined one is only idtrackerai's local identity (nobody labelled that fragment). So a fly without a box in a saved frame still shows which fly it stays after Integrate.</li>
            <li><b>Limits</b> (<Key>L</Key>, on at first; <b>⬚</b> on touch screens): while you draw a box, and for the selected box, the blobs it covers are outlined (YOLO's 50 px squares when the frame's detections came from YOLO, as the integration does). The thick one is the blob the integration will give the box (the one covering the largest share of it; on a tie none: "no blob: tie"). A blob a person labelled as another fly turns red with that fly's number; when it is the thick one the box says "takes fly N's blob": moved or grown that far, the box would take that fly's fragment.</li>
            <li>Tags FMB, NEW-FRAGMENT and CROSSING (buttons) mean the same as in CVAT. A NEW-FRAGMENT tag on a fly also splits its idtrackerai fragment here: from that frame on it is a new fragment until the end of the chunk, so labels are no longer carried across the tag. When two flies trade places in a frame and fixing it swaps the frames before or after, tag both flies NEW-FRAGMENT in that frame (and in the next one, if the fly's fragment goes on wrong), then fix the labels.</li>
            <li>With <b>Carry labels</b> on, a local identity you give a box goes to every box of the same idtrackerai fragment in the frames of the chunk not saved yet (from the nearest frame where you gave it, before, else after; marked ↳), as soon as you open them, in any scene. Frames of the chunk you already saved are relabelled too (their boxes on those fragments; a local identity already used there swaps), so a swap fixed in one frame is fixed in the whole chunk.</li>
            <li><Key>P</Key> with the pointer on a dashed region replaces only the boxes inside it (by their centre) with those of the frame before, and does nothing outside the regions (a local identity copied in is taken off a box outside the region); <Key>Shift</Key>+<Key>P</Key> copies all the boxes of the frame just before (as you left it, saved or not); <Key>C</Key> (<b>Copy region forward</b>, N frames in the box next to it) puts this frame’s boxes inside the dashed region under the pointer into the same rectangle of the next N frames, replacing the boxes there (by their centre), and stops at the last frame of the scene (the message says so; on that frame it copies nothing); those frames show “region from frame …” and are written when you leave each of them or with Save all; with the pointer on a box outside every region (a frame already corrected has no region left there), P and C use that box with a small margin instead; a dashed region whose problem is gone (e.g. the missing fly got its box) stays on that frame in teal, listed as “resolved”, so P and C still work on it; keys typed while a box (N frames, ZT, Frame…) has the cursor go to that box: moving the mouse onto the frame gives them back to the tab; <Key>.</Key> or <b>Repeat</b> does the last action again (a button of the frame, a label, a step, or their keys; a label goes to the box selected now, P to the region under the pointer now); “Machine proposal” starts again from the tracking.</li>
          </ul>
          <p>
            <b>Check labels</b> looks for mistakes in the frames you saved: two flies that swap labels from one frame to the next
            (also where a correction stopped partway and the swap starts again later), one fly of the tracking with two different
            labels, and two boxes on the same fly. Each place says which flies, what is wrong and how far it would go: a few frames,
            the rest of the chunk, or on into the later chunks. The worst come first, the <b>doubtful</b> ones last. Click one to open
            its frame as a <b>Check labels scene</b>: a scene of exactly its flagged frames (the frames you saved from the change to its
            last wrong frame, as listed under it, e.g. frames 1,024,553–1,024,557; <b>Before</b> in the bar still opens the frame before). <Key>F</Key> / <Key>D</Key> step inside it and stop
            at its ends, <Key>Shift</Key>+<Key>F</Key> / <Key>Shift</Key>+<Key>D</Key> go to its last / first frame; the box above
            the scene list says which frames they are, and <b>← Back to scenes</b> there (or the bar's ✕, Back to the list, a scene
            clicked in the list) gives F / D back to the scenes of the list, unchanged. The bar above the frame goes to the next
            place and back to the list, which is checked again with what you saved since. <b>Fine</b> takes away a place that is right as it is; it comes back only if the boxes of those flies change there.
            Nothing is ever corrected for you. It takes some seconds (a 12-fly night about 15 s).
          </p>
          <p>
            <b>"Nothing found" is no proof that the labels are right.</b> The check misses:
          </p>
          <ul>
            <li>swaps in which the flies jump further than the distance between them (two flies close together that move fast, or that were not seen for some frames);</li>
            <li>mistakes in stretches where nobody saved a frame (the <b>QC</b> tab's identity swaps may show some of them);</li>
            <li>a label that is wrong in every saved frame: nothing changes there, so there is nothing to notice.</li>
          </ul>
          <p>
            One missed swap can leave two flies with each other's names for the rest of the recording, so look yourself at the places
            where flies touched or were lost.
          </p>
          <p>
            <b>Integrate</b> runs this check first. With nothing to look at it goes on by itself; otherwise it shows the list
            (with a ZT range, the places outside it apart) and you choose: <b>Do not integrate yet</b> or <b>Integrate anyway</b>.
            If the check does not work it says so, and you choose too.
          </p>
          <p>
            <b>Video of doubtful scenes</b> makes a video of the places most worth looking at, worst first: possible swaps in the
            tables (the QC tab's check), what Check labels finds in your saved boxes, flies that were one blob and came apart, and
            uncertain proposals. Places close together are one scene. They are ordered by how likely a mistake is there and how long
            it would last. Choose how many scenes (20) and, if you want, a ZT range; the expected length is shown before you start.
            Each scene plays in slow motion and holds just before and just after the doubtful moment; the line below says what is
            doubtful. Boxes a person saved have a full line, proposals nobody saved a <b>dotted</b> one. If the validated tables give
            the flies other names than the boxes of now, both are shown: tables left, boxes right.
          </p>
          <ul>
            <li>Click a scene in the list to see it; <b>Frame …</b> opens it in this tab (the video opens again where it was). <b>Fine</b> keeps a place out of the next videos, and out of Check labels, until its boxes change.</li>
            <li>It is only made when you ask, on the server, one at a time and at low priority; you can close the window and go on working. A video of 20 scenes takes between 10 minutes and an hour, depending on how busy the server is. Nothing in the experiment is changed.</li>
            <li>When boxes are saved or the tables are written afterwards, it is marked <b>outdated</b>: it shows how it was. Old videos are deleted when they take too much room, so download what you want to keep.</li>
            <li>It shows what the checks doubt. A mistake none of them notices is not in it, and a scene in it is often right.</li>
          </ul>
          <p>
            <b>Integrate</b> runs <code>integrate-human-annotations --source validator</code> over a ZT range. Without one it covers
            every tracked chunk, so the end of the recording is not left out when your last saved frame is earlier; tick
            <b>Annotated only</b> to integrate only from the first to the last frame you saved. While it runs, <b>■ Stop</b> kills it
            (nothing is written), e.g. when you notice a missing annotation.
            It writes the validated tables as feathers in <code>flyhostel/validation</code> without touching the database, and lists the annotated
            frames that still have problems above the legend. <b>Write validated tables…</b> then runs <code>save-human-annotations</code>,
            which replaces the <code>_VAL</code> tables of the database with the last integration of the ZT range: frames outside the range
            are dropped from them (a ZT 21–21.5 write on top of a ZT 12–24 one leaves only ZT 21–21.5). Before writing, the tab compares
            the two: when frames now in the tables would be lost, the confirmation says how many frames and rows and which ZT / frame
            span, and nothing is written unless you go on. To keep a whole night, integrate the whole night, then write.
          </p>
          <p>
            <b>Lasting swaps.</b> When <b>Write validated tables…</b> succeeds, the server searches the new validated tables for
            identities that change flies and stay so for at least a minute (the method of the swap scan of December 2026, which
            found 18 such swaps in 15 of 312 experiments). The result is under <b>After the last integration</b> (or
            <b>Validated tables</b>): <i>✓ No lasting swap found</i>, or each suspect with its flies, ZT range, how long and a
            score; click one to open its frame. <b>Search for lasting swaps</b> runs it on an experiment written before (a few
            seconds to a few minutes; read only, nothing is changed). The suspects are also a set in the <b>Review clips</b> tab
            (<b>Review N in Review clips</b>): left the tables now, right the identities exchanged back; answer <b>OK</b> when the
            tables follow the flies (no swap) and <b>Not OK</b> when the identities change flies. Nothing is corrected from here.
            It misses swaps without a jump (flies fighting, tumbling or flying through each other), swaps while two identities
            sit on one fly, and it cannot say which side of a swap is right.
          </p>
          <p>
            The integration's output (in the console, and <code>validator_problem_blocks.csv</code>) gives each run of frames with problems
            a link such as <code>/?tab=annotate&amp;experiment=FlyHostel1_3X_…&amp;frame=123456</code>: opening it loads that experiment
            (unless it is loaded) and shows that frame here, as the CVAT links did.
          </p>
        </Section>

        <Section id="help-review" title="Review clips">
          <p>
            Goes through a <i>review set</i> one item at a time: you watch the item's clip and press <b>OK</b> or <b>Not OK</b>,
            with an optional note. Two sets so far: the proposed corrections of the 18 lasting identity swaps of the swap scan
            (left the validated tables now, right after the correction, the whole arena between them) and the 55 redone
            single-fly clips of the four 12X experiments (left the crop used now and the new crop, right the arena twice their
            size, zoomed on the flies concerned, with today&apos;s identities and the whole arena as a small inset; the 20 that
            need new predictions come first). The tab is not tied to the loaded experiment.
          </p>
          <p>
            The clips slow down early: from 1.5 s before the flies concerned first come within 3 body lengths of each other
            (7.5 mm) until they part, they play at half real time with every frame shown, 8 times slower still around the
            moment itself, with a pause just before and just after it. Only far from any such approach do they fast-forward
            (the single-fly clips go through the rest of the 5 min chunk at about 43x). The speed is written at the top of
            every frame (<i>speed 43x</i>, <i>speed 1/2x</i>, <i>HOLD</i>); the green line over the timeline of a single-fly clip
            marks the parts played slowly. The swap scenes&apos; rows reach 4 s before the change, so their approach starts at
            most 4 s before it.
          </p>
          <p>
            Pick the set, then optionally a group or an experiment, and a status (To review / OK / Not OK). The line under them
            counts what was reviewed (e.g. <i>12 of 55 reviewed</i>). A clip is drawn on the server the first time it is asked for
            (10–40 s, the item open and the next one are asked for at once); <b>Make all clips shown</b> draws the missing ones in
            one job. With <i>next after a verdict</i> ticked, OK / Not OK open the next item not reviewed.
          </p>
          <p>
            Each verdict is saved with your name and the time, per experiment, and the set&apos;s <code>verdicts.csv</code> (link in
            the toolbar) holds the latest verdict and note of every item: what the next step (the correction, putting the redone
            files in place) reads. Pressing again replaces the verdict; <i>history</i> lists every press, <i>clear</i> takes it back.
            Nothing else is written: not the databases, not the annotations. On a phone the buttons are under the clip; the
            list of items is below them. Link to an item: <code>/?tab=review&amp;set=&lt;set&gt;&amp;item=&lt;item&gt;</code>.
          </p>
        </Section>

        <Section id="help-exchange" title="Drive exchange">
          <p>
            Lets people running their own copy of this app annotate experiments (in the <b>Annotate</b> tab) on their
            computer. Experiments and annotations go through one Google Drive folder that the publisher shares with every
            annotator as Editor. Each person connects to it once with <code>rclone config</code> (a Google Drive remote,
            e.g. named <code>gdrive</code>); <b>How to set up</b> in the tab lists the steps. Your Google login stays in rclone's
            own configuration and is never sent to this app. Set <b>Shared folder</b> (e.g. <code>gdrive:FlyHostelExchange</code>) and
            <b> Your name</b>, then Save. Your name goes on the frames you save when the app has no login.
          </p>
          <p>
            When Drive cannot be reached the card says why and how to fix it, with the command to run on the computer running
            this app (copy button) and rclone's own message under <i>Show rclone's message</i>. The usual one is an expired
            sign-in: run <code>rclone config reconnect &lt;remote&gt;:</code> there (e.g. <code>rclone config reconnect gdrive:</code>).
            Sign-ins made with your own Google Cloud OAuth app expire every 7 days while the app is in <i>Testing</i>: publish it to
            production in the Google Cloud console, or leave client_id / client_secret empty in <code>rclone config</code>.
          </p>
          <p>
            <b>Publisher</b> (the lab): load the experiment, prepare its scenes in the Annotate tab, then <b>Publish to Drive</b>.
            <b> Whole experiment</b> sends the experiment folder as it is (tens of GB). Unticked (the default), a
            <b> minimal bundle</b> is made and sent: clips of the scene frames only, the database cut down to them, the blobs
            segmented here and the scene list, a few hundred MB. Making it the first time reads every scene frame (about half
            an hour for a thousand scenes); publishing again redoes only what changed. In a bundle only the scene frames can be
            shown (others are blank), and the PE, Ethograms, QC, Pose and SLEAP tabs are grayed out. <b>Update annotations on Drive</b> sends only a snapshot of
            the annotations here (with everyone's merged work and the solver's proposals) and the scenes. Under <b>Annotators</b>,
            <b> Check</b> downloads someone's annotations and compares them with yours; nothing is written until you <b>Apply</b>.
          </p>
          <p>
            <b>Annotator</b>: under <b>Experiments on Drive</b>, <b>Download</b> an experiment (it goes into your videos folder),
            <b> Open</b> it and annotate in the Annotate tab. <b>Upload my annotations</b> sends your copy to the shared folder;
            <b> Check for updates</b> brings in the publisher's latest snapshot (other people's merged work, new proposals, scenes).
            The <i>Problems</i> column says how many problems (flagged frames) the publisher sent to fix, or <i>none sent</i>.
            An experiment Drive does not answer for (a slow network) is listed with the error and a <b>Retry</b> button; the
            others are listed as usual.
          </p>
          <p>
            A check lists the frames it would take, and the frames saved differently on both sides since you last
            exchanged (<i>conflicts</i>). For each conflict, keep the version here or take the other one; <i>the newest save</i>
            picks by save time. Click a frame number to look at it in the Annotate tab, and save the frame open there before
            applying, otherwise your unsaved edit would overwrite what comes in. Your own work coming back through the
            publisher is recognised and never shows up as a conflict.
          </p>
          <p>
            <b>Problems of an integration</b>: annotators cannot integrate (a minimal bundle has too little of the experiment, a whole
            copy needs flyhostel's environment), so the publisher does it. After importing their work, the publisher integrates in
            the Annotate tab and presses <b>Send problems to annotators</b> under <i>After the last integration</i>: the frames still
            with problems, the fragments with more than one identity, the frames missing flies and the lasting swaps go to Drive with
            the experiment (a minimal bundle is built again to hold those frames too, with a few frames around them). The annotator's{' '}
            <b>Check for updates</b> brings them: their Annotate tab lists them in the same panel, marked <i>From the publisher's
            integration</i> with its time; a row opens its frame. Fix it, tick <i>looked at</i> (kept on your computer only; the
            publisher sees how many in the Annotators table after your upload), then <b>Upload my annotations</b>. The publisher
            imports, integrates again and sends the new list, which replaces the old one (and its ticks), until it says
            <i> nothing left to fix</i>.
            The findings of <b>Check labels</b> go too, in their own section (<i>Check labels (the publisher's, time)</i>: the
            frame, the flies and what is wrong, e.g. <i>the boxes of flies 9 and 10 are on the same fly</i>), so problems found
            before integrating can be sent without integrating: the button then works with Check labels alone and says what it
            sends. Findings marked fine are left out; when the tracking changed after the check, run Check labels again first.
          </p>
          <p>
            Annotators can run this app without flyhostel and idtrackerai (<code>pip install ".[annotator]"</code>): then the
            tabs that need them are grayed out, and new boxes start around the tracked centroids instead of the segmented blobs.
          </p>
        </Section>

        <Section id="help-pose" title="Pose">
          <p>
            One fly at a time: the frame cropped around it (<i>Zoom</i>: in squares of the pose;
            dashed: the square SLEAP saw) with its body parts coloured by confidence (green ≥ 0.8,
            orange 0.5–0.8, red &lt; 0.5). Hover a part, or its row in the table, to see its
            name, confidence and position (frame pixels). The table lists every part, also the
            ones not detected, with the frame's parts detected, confidence, pose score and the
            instance score stored by SLEAP. <i>Frames around</i> plots the three measures for
            every frame within the window (± 2, 10 or 60 s); click to go to a frame. The
            buttons move by a chunk, 1 s, 10 or 1 frames; <i>Open in Group viewer</i> shows the
            same frame there; <i>Open in Ethograms + Group viewer</i> opens this fly's ethogram at
            that frame and moves the Group viewer to it as well (grayed out when the fly has no
            ethogram). A fly without a position in a frame (not tracked) has its pose
            listed but not drawn. After the pose pipeline ran again for a fly, <i>Recompile
            pose</i> builds its pose file again from the chunks' predictions (about a minute;
            progress in the console); next to it, when the current file was compiled.{' '}
            <i>Label in SLEAP</i> opens the same frame of the fly in the SLEAP labels tab.
          </p>
        </Section>

        <Section id="help-sleap" title="SLEAP labels">
          <p>
            Ground truth for the pose model, written into the SLEAP training files of{' '}
            <code>/flyhostel_data/fiftyone/FlyBehaviors</code> (<code>labels_train*.slp</code>,{' '}
            <code>labels_test*.slp</code>) as <code>sleap-label</code> does, so the file still opens
            there (SLEAP 1.3.3). Each video of these files is one chunk of one fly
            (<code>SLEAP_DATA/&lt;experiment&gt;_&lt;chunk&gt;_&lt;local id&gt;/</code>, a copy of its
            single-animal video); the list on the left holds the frames of the loaded experiment
            in the chosen file: labelled (green), with a prediction only (blue ring) or suggested
            (dashed). <i>To label</i> keeps those without a user instance.
          </p>
          <p>
            <i>Label a frame of</i> opens any frame of a fly (<i>Viewer frame</i>: the Group
            viewer's), also outside the list; its chunk video is copied into{' '}
            <code>SLEAP_DATA</code> and added to the file when you label it. A frame without
            label shows the prediction dashed: the file's, else the fly's pose file. Start from
            it (<Key>Enter</Key> or double click) or from the mean instance of the file, laid
            along the fly's body (its head may land on the abdomen: <i>Rotate 180°</i>,{' '}
            <Key>R</Key>), then drag the points into place. A point is visible or not (right click, <Key>V</Key> or its
            box in the table); a point not visible keeps its position and is drawn hollow.
            A point not placed yet (none predicted) is placed by selecting it in the table
            and clicking the image. Colours: left side orange, right side blue, head yellow, thorax and abdomen purple.
          </p>
          <p>
            Every change is sent right away; the server writes the file about two seconds
            after the last one (status next to <i>Save now</i>), keeping a copy of the file as
            it was before the first write since the server started
            (<code>~/.cache/idtrackerai-validator/slp_backups/</code>, the last 20). If the file
            was changed elsewhere in the meantime it is not overwritten: <i>Reload</i> reads it
            again and drops the changes not written. <i>Delete label</i> removes the frame's user
            instance (the prediction stays); <Key>Ctrl</Key>+<Key>Z</Key> undoes any change.
          </p>
          <p>
            <b>Train…</b> opens the training panel: <i>Queue training</i> saves the file and puts{' '}
            <code>sleap-train</code> in the <a href="#help-gpu-queue">GPU queue</a> with the configuration of a previous model
            (<i>Config of</i>, default the newest complete one) and this file as training labels (10 % kept for validation, as
            before). It reads the file when it starts, so labels made while it waits are included. The model goes to{' '}
            <code>models/</code> under SLEAP's name (<code>&lt;date_time&gt;.single_instance.n=&lt;frames&gt;</code>); the panel
            shows the epochs done (it usually stops before the maximum, when the validation loss stops improving) and the
            models made so far with their best validation loss.
          </p>
        </Section>
        <Section id="help-gpu-queue" title="GPU queue">
          <p>
            <code>imgstore-crop-arenas</code> and <code>sleap-train</code> do not start right away: they wait in the GPU queue
            (Data collector tab, and the training panel of the SLEAP labels tab) until the GPU has room for them. Running out of
            GPU memory is what breaks these jobs (a crop whose encoder cannot get memory waits an hour before trying that chunk
            again), so the rule is about memory: a job starts when its <i>estimate</i> fits in what is <i>available</i> = total −
            used now − what the running GPU jobs may still take (their estimate minus what they use now: a crop's encoders come
            and go chunk by chunk, and a job just started has not allocated yet) − a 4 GB margin. <i>Used now</i> includes
            everything on the GPU, also nextflow's SLEAP inference and jobs started by hand. The estimate is 1.4 GB per encoder
            for a crop (4 at once) and 12 GB for a training, or the peak measured in the last runs of that kind when higher. At
            most one training runs at a time. First in, first out: when the first job does not fit, the ones behind it wait too
            (so a training is not passed by a stream of crops); <i>Run next</i> moves a job to the front, ✕ takes it out, ■ stops
            a running one. The bar shows the memory used, reserved and the margin; the first waiting job says why it waits.
            Jobs run in the background and survive server restarts; with no server running, nothing new starts.
          </p>
          <p>
            A running crop has a pause button (also crops started outside the queue): the chunks being encoded finish
            (<i>pausing…</i>) and no new chunk starts (<i>paused</i>; a paused crop reserves no GPU memory, so the queue may start
            other jobs) until you press play. The pause is the file <code>crop_arenas.pause</code> next to the recording's
            <code>metadata.yaml</code>: <code>touch</code> / <code>rm</code> it does the same from a shell. Crops started before
            pausing existed have no button; stop and <i>Resume</i> them to get it.
          </p>
        </Section>

        <Section id="help-overview-tab" title="Metadata overview">
          <p>
            A dashboard of every experiment listed in <code>index.txt</code>, built from the
            <code>ethoscope_metadata</code> of each database (one row per fly). It does not
            depend on the loaded experiment. The first visit reads all databases (a few
            seconds); <i>Refresh</i> reads them again.
          </p>
          <ul>
            <li>
              <b>Find experiments</b> answers questions like "how many experiments have a fly of
              genotype A living with flies of genotype B, recorded between two dates?": pick a
              <i>Genotype</i>, who it is <i>living with</i> (a genotype of at least one other fly of
              the same experiment, <i>no one (isolated)</i> for a fly alone in its experiment, or
              <i>only its own genotype</i>) and a date range. Once a genotype is chosen, a second list
              next to it narrows to experiments with exactly that many flies of it (e.g. 1
              iso31xmz19 living with 1 nAChRalpha4rye). Any of them can be left empty. The number of matching experiments is shown below, and every chart and
              the table are restricted to them. Each list shows only the choices that still give
              results, with their number of experiments.
              <i>Analyzed</i> and <i>Validated</i> (any / only / exclude) keep or drop the experiments
              with a database, and the validated ones: with <code>_VAL</code> tables, or with a single
              fly (those are never validated, their tracking is final). <i>DEG labels</i> does the same for
              experiments where at least one fly has labelled frames in a deepethogram project (the
              ground truth ethograms, e.g. made in the Ethograms tab); the <i>DEG</i> column of the
              table counts those videos (one per chunk of a fly). <i>Arena</i> keeps (only) or drops
              (exclude) the flies recorded in an arena of a multi-arena recording
              (<code>…/arenas/&lt;n&gt;</code>), as opposed to a normal petri dish.
              <i>First night</i> keeps the experiments where every fly is on its first night in the
              FlyHostel (only) or those with a fly that was already there the night before (exclude).
              It is detected automatically, not read from <code>experiment_order</code>: a fly with the
              same ethoscope, date and ROI (<code>machine_name</code>, <code>date</code>,{' '}
              <code>region_id</code>) in an experiment of the same FlyHostel the day before is on its
              second night. The <i>First night</i> column of the table shows ✓, <i>no (night 2)</i> or{' '}
              <i>k/N back</i> (hover: each fly and where it was the day before), and the fly properties{' '}
              <i>Night in the FlyHostel (auto)</i> / <i>Previous experiment of the fly (auto)</i> can be
              charted and exported. The <i>Days in FH before</i> column counts the days the flies had
              already spent in the FlyHostel (the largest of the experiment's flies; hover: each fly):
              days since the first FlyHostel experiment of the same ethoscope fly, in any FlyHostel, the
              rule the analysis pipelines use to leave out flies that are not fresh. It is 0 for fresh
              flies; the fly property <i>Days in the FlyHostel before this experiment (auto)</i> can be
              charted and exported.
            </li>
            <li>
              <i>Cohoused with (other genotypes)</i> is the genotypes of the other flies of a fly's
              experiment, other than its own; cross-tabulate it with <i>Genotype</i> to see every mix.
            </li>
            <li>
              <b>Not analyzed experiments.</b> Experiments in the metadata sheets (the CSV exports in
              <code>/flyhostel_data/metadata</code> of the sheets listed in the googleapi config) that
              have a folder in the videos directory but no database yet are shown too, marked
              <i>not analyzed</i>. Use the <i>Analyzed</i> toggle of <i>Find experiments</i> or chart to show or
              hide them; their metadata comes from the sheet instead of the database.
              <i>Download metadata sheets</i> downloads those CSV exports again
              (<code>download_metadata_sheets</code>, in the background) and reloads the dashboard;
              databases are not changed.
            </li>
            <li>
              <i>Rebuild index</i> rewrites <code>index.txt</code> with every database now in the videos
              folder (same as <code>find -L -maxdepth 4 -mindepth 4 -regex .*FlyHostel.*db -not -name index.db</code>),
              in the background, and reloads the dashboard. Progress shows in the console.
            </li>
            <li>
              <b>While the dashboard loads.</b> Reading every database can take minutes on a busy server.
              The toolbar is there as soon as the tab opens: <i>Download metadata sheets</i> and{' '}
              <i>Rebuild index</i> work at once (their jobs do not wait for the dashboard), while the
              search, <i>Count</i>, <i>Add chart</i>, <i>Reset charts</i> and <i>CSV</i> stay grayed out until
              it arrives (hover: why). In the dashboard's place: <i>Loading metadata… 12 s</i>, how many
              databases are read, and, after 10 s, <i>slow: server busy (load L on N cores)</i> when the
              server's load average is above its number of cores.
            </li>
            <li>
              <b>Fixing metadata.</b> After correcting a sheet (e.g. a light cycle written in the wrong
              column), click <i className="fa fa-cloud-download" /> next to the experiment (experiments
              table or light cycle list). It downloads that experiment's rows from the sheets
              (<code>download_flyhostel_metadata</code>, ~10 s) and shows them with checks: one row
              per animal, FlyHostel number / date / time matching the experiment, identities present
              and unique, genotype filled in, light cycle encoding. Changed cells are highlighted
              (hover for the current value), and the rows are also printed in the console. Nothing is
              written until <i>Write to database</i>; failed checks (✗) must be confirmed first. The
              old metadata is saved in <code>&lt;experiment&gt;/metadata_backups/</code>.
            </li>
            <li>
              <i>Predownload sheet metadata</i> (experiments table) downloads the sheet rows of every
              experiment in the table at once (about 30 s for all of them) and compares them with each
              database, without writing anything. The <i>Sheet</i> column then says what would change:
              <i>✗ check failed</i>, <i>changes</i> (a key value such as genotype, identity or light
              cycle differs, or the number of rows), <i>fills empty cells</i> (key values only appear
              where the database had none, e.g. light cycle), <i>minor changes</i> (other columns) or
              <i>= same</i>; hover for details and sort by it. The ☁ button then opens at once with the
              predownloaded rows; <i>Download again</i> in the dialog fetches them anew (after editing
              the sheet). Predownloads are kept until the server restarts.
            </li>
            <li><i>Count</i> switches every chart between experiments and flies.</li>
            <li>
              <b>Click a bar to filter</b> on that value; click more bars to add values.
              Whenever a search, a <i>Find experiments</i> query (kept between visits) or a bar filter
              is on, a blue banner above the charts says how many experiments they hide (and whether the
              loaded one is among them), with one chip per restriction (click one to remove it) and{' '}
              <i>Clear all</i>. A chart
              ignores its own filter, so the other values of that property stay visible.
            </li>
            <li>
              A fly-level filter keeps the matching flies and the experiments with at least
              one of them: the table shows <i>(n match)</i> when only some flies of an
              experiment do.
            </li>
            <li><i>Add chart</i> lists every metadata column found, with the share of flies that have a value; × removes a chart.</li>
            <li><i>Cross-tabulation</i> counts two properties against each other (e.g. genotype × group size).</li>
            <li>
              <i>Open</i> in the experiments table loads that experiment in the Group viewer. The
              loaded experiment's row is highlighted with a <i>loaded</i> badge, and the table scrolls
              to it when the tab is shown; <i className="fa fa-crosshairs" /> <i>Loaded experiment</i>{' '}
              scrolls back to it (or says which search, query or filter hides it).
            </li>
            <li><i>CSV</i> downloads one row per matching fly with all metadata columns.</li>
          </ul>
          <p className="help-note">
            Values are shown as written in the metadata sheets: <code>FEM</code> and <code>VFEM</code>,
            or <code>NO</code> and <code>N</code>, are separate values. Empty cells, <code>NONE</code>
            and <code>nan</code> count as <i>(missing)</i>.
          </p>
          <p>
            <b>Light cycle.</b> Depending on the metadata sheet, the light cycle (LD, DD, LL) was
            written in <code>light_cycle</code>, <code>condition</code>, <code>experiment</code> or at the
            end of <code>vial</code>. <i>Light cycle (merged)</i> gathers them; <i>Light cycle recorded in</i>
            says from which column. A fly without one takes its group's. Experiments not using
            <code>light_cycle</code> are listed under <i>Non-standard light cycle encoding</i> and marked ⚠
            in the experiments table. Only the dashboard is affected: the databases are unchanged.
          </p>
        </Section>

        <Section id="help-data" title="Data management">
          <p>
            Every experiment folder in the videos drives, with the space it takes and whether its
            critical files are in <code>/flyhostel_data/backup</code> (copied there by flyhostel's backup
            script: database, index.db, metadata.yaml, landmarks, configs, raw chunks 0–399, pose of the
            chunks among those that the database tracks, motionmapper outputs, interactions, PE traces and validation files).
          </p>
          <ul>
            <li><i>Backup</i>: <b>backed up</b> = every critical file has a copy of the same size that is not
              older; <b>outdated</b> = some changed since (e.g. the database); <b>incomplete</b> = some have no
              copy; <b>no backup</b> = no folder in the backup. ▸ lists the files concerned.</li>
            <li><i>Not in backup</i>: space taken by files with no identical copy, critical or not (chunks from
              400 on, idtrackerai sessions, motionmapper movies, …). They are lost on delete.</li>
            <li><b>⚠ gaps</b>: the chunks tracked in the database, or the raw chunks, are not consecutive.
              This is a serious problem; ▸ lists the missing chunks and <i>Backup: ⚠ chunk gaps</i> filters them.</li>
            <li><i>Dropbox index</i>: listed in <code>FlyHostel&lt;N&gt;_dropbox_index.txt</code> of the videos
              folder, a snapshot that may be old.</li>
            <li>The table shows the last scan. <i>Scan all</i> walks every folder again in the background
              (several minutes); ↻ rescans one experiment.</li>
            <li><i>Delete</i> is only enabled for backed-up experiments that are not loaded. You type the
              experiment name to confirm; the server scans it again, deletes the folder (the backup is not
              touched) and removes its database from <code>index.txt</code>.</li>
          </ul>
          <h3>Files on Dropbox</h3>
          <p>
            Lists every file of a folder on Dropbox (☁ in a row of the table, or type a folder relative to{' '}
            <code>dropbox:/Data/flyhostel_data/videos</code> and press <i>List</i>), next to its local copy:
            <b> same size</b>, <b>verified</b> (contents hashed earlier), <b>different size / content</b>,{' '}
            <b>no local copy</b>. The pattern selects the files, as a <i>Glob</i> (<code>*.slp</code>: any
            file name ending in .slp, in any subfolder; with a <code>/</code> the whole path, e.g.{' '}
            <code>flyhostel/**/*.slp</code>; <code>?</code> one character, <code>[0-4]</code> a set) or a{' '}
            <i>Regex</i> (JavaScript, searched in the path in the folder, e.g.{' '}
            <code>^000[0-4]\d\d\.(mp4|npz)$</code>), together with <i>Local copy</i>; the counts cover every
            match, the table shows the first 1000.
          </p>
          <p>
            <i>Delete N on Dropbox</i> deletes the selected files that have a local copy of the same size; you type
            the number of files to confirm. The server hashes each local copy first and deletes a file only when
            its Dropbox content hash matches and neither copy changed meanwhile; the others are kept and listed in
            the console. Local copies are never touched. Deleted files can be restored from Dropbox's deleted files
            for a while and are logged to <code>~/.cache/idtrackerai-validator/deleted_from_dropbox.jsonl</code>.
          </p>
          <p>
            Untick <i>Safe mode</i> (ticked again on every page load) to delete files Dropbox does not need to keep at
            all: the button then deletes every matching file, also those with no or another local copy, without
            hashing anything. The dialog says how many of them have no local copy of the same size.
          </p>
          <h3>Restore from Dropbox</h3>
          <p>
            Experiments deleted here are still on Dropbox (<code>dropbox:/Data/flyhostel_data/videos</code>).
            The card below the table lists the experiment folders that are on Dropbox but not in the videos
            drives, with the deepethogram (DEG) videos made from them (<i>DEG labelled</i>: videos with a
            labels CSV, in <code>/flyhostel_data/fiftyone/FlyBehaviors/DEG*/*/DATA</code>; hover for the projects).
          </p>
          <ul>
            <li><i>List Dropbox</i> lists Dropbox and the DEG projects again (~30 s) and inspects the candidates with
              labelled DEG videos: size, raw chunks and whether the database is there. ⓘ inspects another one.</li>
            <li><i>Show</i>: only the experiments with labelled DEG videos (default), with any DEG video, or all.</li>
            <li><i>Restore</i> (one row, or the checked rows) shows how much each drive receives and keeps free,
              then copies the experiments with rclone (one at a time per drive; progress in the console). Each one
              lands in its usual folder, its database is added to <code>index.txt</code> (it then appears in the
              experiment picker) and it is scanned. The server refuses when a drive would keep less than 50 GB free.</li>
            <li><b>partial</b>: an earlier restore stopped half way; restoring again resumes it, copying only the
              missing files. <b>in backup</b>: its critical files are also in the local backup.</li>
          </ul>
        </Section>

        <Section id="help-monitor" title="Monitor">
          <p>
            What the nextflow pipelines of this computer are doing: <b>idtrackerai</b>{' '}
            (<code>idtrackerai_v3</code>), <b>pose estimation</b> and <b>behavior prediction</b>, each a folder of{' '}
            <code>vsc-scripts/nextflow/pipelines</code> with a CSV of experiments (<code>idtrackerai.csv</code>,{' '}
            <code>videos.csv</code>, <code>animals.csv</code>). Refreshed every 10 s while shown (<i>Auto refresh</i>).
          </p>
          <p>
            <b>Server resources</b> (top card, every 5 s): how busy this computer is. <b>RAM</b>: used of total and what
            is still available (the cache is given back when programs need it), swap. <b>CPU</b>: average use of all
            threads, how many threads that amounts to, load average (1 / 5 / 15 min), time waiting for the disks, and one
            cell per thread (darker = busier). <b>GPU</b>: compute and memory use, temperature, power, number of
            processes. A tile turns amber from 80 % (<b>busy</b>) and red from 95 % (<b>full</b>); the line under each is
            the last hour (hover for the value at a time; the server keeps it while running).{' '}
            <i>Busiest processes</i> lists those using the most CPU or RAM and every GPU process (click a column to sort;
            CPU in cores, so 2.0 = two threads fully used).
          </p>
          <ul>
            <li><b>running</b>: a nextflow run is going on in the folder. Its tasks per process (done / cached /
              running / failed) come from the folder's <code>.nextflow.log</code>; each task is matched to its
              experiment from its script. Failed tasks are listed with their work dir.</li>
            <li><i>In this run</i>: the CSV rows of the running batch, with their tasks and what runs now.{' '}
              <b>still marked 1</b>: the run processes it but its row lost the batch stamp (the CSV was saved
              over, e.g. by an editor with the old version open), so the queue will take it again.{' '}
              <b>complete</b> (pose estimation): listed in <code>completed/&lt;batch&gt;.txt</code>; its flies are then
              added to <code>animals.csv</code> marked 1.</li>
            <li><b>Behavior prediction, per fly</b> (from its files on disk): <b>done</b> = its ethogram figure and sleep
              were written by this batch (the last steps); <b>explorable</b> = its behavior predictions were written by this
              batch, so the Ethograms tab already shows them; <b>pending</b> = not yet. The boxes are its outputs in pipeline
              order (pose, movie, pe, behavior, sleep, ethogram): filled = written by this batch, outlined = an older output,
              dashed = missing; hover for the time. <i>Ethogram</i> / <i>Pose</i> load the experiment (unless loaded) and show the
              fly in that tab. In <i>Recent batches</i> the identities are coloured the same way.</li>
            <li><i>Queued</i>: rows marked 1. With a queue (<code>nohup ./run_queue.sh &gt; run_queue.log 2&gt;&amp;1 &amp;</code>{' '}
              in the pipeline folder; pose estimation and behavior prediction) they start, in this order, when the
              current run ends: <i>queue stopped</i> means no <code>run_queue.sh</code> is running there.
              idtrackerai has no queue: its rows marked 1 are those of the run started by hand.</li>
            <li><b>Relaunch failed tasks</b> (pose estimation, behavior prediction): nextflow ignores failed tasks, so a run
              ends normally and their fly / experiment just stops there. For every batch whose last run had failures, and whose
              rows were not re-queued since, it lists each failed task with the error it ended on and the deepest frame of our
              own code (▸ for the end of its <code>.command.err</code>), with the time it failed next to its work dir (to tell
              failures before a fix from those after it). When they all failed with the same error, fix that
              first: relaunching would fail the same way. Then press <b>Re-queue</b>: it marks their rows 1 again (as <code>run_queue.sh</code> expects, under its lock) so the
              queue takes them in its next round; with a same-cause warning it asks for a second click. Or copy{' '}
              <i>Run batch … again now</i> (<code>nextflow run … -resume &lt;session&gt; --batch …</code>) into a terminal, only
              when no run is going on in the folder (not started from the app: a run started by the server would stop with it).
              Both resume the nextflow session: what completed before is reused from the cache.</li>
            <li><i>Recent batches</i>: the last batch stamps of the CSV; <i>run_queue.log</i>: its last lines.</li>
            <li><i>Open</i> loads the experiment in the viewer.</li>
          </ul>
        </Section>

        <Section id="help-collector" title="Data collector">
          <p>
            From a new recording on <b>cv2</b> (the recording computer) to idtrackerai settings that work, in three cards.
          </p>
          <ul>
            <li><b>Running now</b> (top): every <code>imgstore-crop-arenas</code> and <code>preprocess-sample</code> running on
              the server, also those started by hand, with chunks done / total, how long it has run, the time left (tqdm's
              estimate for crops, the pace so far for preprocess-sample) and when its log was last written (in amber after an
              hour). Refreshed every 10 s; <i>Show</i> chooses the experiment and scrolls to its card, ■ stops it.</li>
            <li><b>Fetch from cv2</b>: pick the day it was <i>Recorded on</i>; the table lists that day's experiments on cv2:
              when they started (UTC) and at which ZT, how much cv2 has, what a fetch copies (<i>Up to ZT30</i>: the folder's
              files and the chunks starting before ZT 30, i.e. the first day and a buffer; later chunks are not needed) and how
              much of it is <i>here</i> already, and whether it is <i>analyzed</i> (its folder, or one of its arenas, has a
              database; hover for the files) and <i>validated</i> (that database holds the <code>ROI_0_VAL</code> and{' '}
              <code>IDENTITY_VAL</code> tables; for a recording split into arenas, which arenas). The <i>analyzed</i> badge is shown next to the experiment of <i>Segmentation settings</i>. ZT0 is the experiment's <code>reference_hour</code> in the metadata sheets
              (12:00, marked *, while the sheets do not have it). <b>Fetch N selected</b> copies the missing files with rsync
              (resumable; files written in the last 10 min are skipped, so it can run while cv2 still records); the console
              shows the progress. A drive must keep 50 GB free. <b>Schedule…</b> fetches the selected experiments later
              instead: choose <i>Start at</i> and <i>Schedule N selected</i>; the server starts it at that time (this page can be
              closed), decides then what to copy (so chunks recorded until then are included) and waits for a fetch that is still
              running. The table marks them ⏱ with the time; <i>Scheduled fetches</i> lists them with <i>Start now</i> and ✕
              (cancel), and the console follows them once they start. <a href="http://10.43.205.5:8000" target="_blank" rel="noreferrer">10.43.205.5:8000</a>{' '}
              shows cv2's folders in the browser. Experiments that are here but no longer on cv2 are listed too, marked{' '}
              <i>only here</i> (chunks counted in the local folder, nothing to fetch), so their settings can still be made;
              when cv2 cannot be reached only the experiments here are listed.</li>
            <li><b>Send to VSC</b> (the <i>VSC</i> bar of the same card): copies experiment folders that are here to the VSC, into its{' '}
              <code>$FLYHOSTEL_VIDEOS</code> with the same <code>FlyHostelN/NX/&lt;date&gt;/</code> layout: <i>→ VSC</i> on a row sends that
              experiment, <i>Send N of &lt;date&gt; to VSC</i> every one of the day (all FlyHostels). One rsync per experiment, followed in the
              console; files already there are skipped and a transfer that was cut off goes on where it stopped, so pressing Send again is
              safe. <b>■ Stop</b> (next to <i>sending N</i> while a send runs, from any browser) ends it: the experiment being sent stops
              (its partial file stays on the VSC, so sending again goes on from it), the next ones are not started, Connect to VSC stays
              connected. The <i>VSC</i> column shows the last send (✓ / ✗, ■ stopped, with the time). The VSC only lets this computer in after you sign in at{' '}
              <a href="https://firewall.vscentrum.be/" target="_blank" rel="noreferrer">firewall.vscentrum.be</a> with your KU Leuven
              authenticator, and each login then asks for a two-factor approval. So first press <b>Connect to VSC</b>: the bar shows the
              link the VSC sends (open it, also on your phone, and approve it in the KU Leuven authenticator app; if ssh asks something
              else, the question appears with a box to answer it), and once approved it says <i>connected until HH:MM</i> (8 hours, see
              Settings). Every check and send in that time reuses this one login, with no new approval; <i>Disconnect</i> ends it. Each
              send checks the connection first (<i>Check connection</i> does it alone) and, when the firewall is closed,
              says so and shows the rsync command that pulls the same experiments from the VSC instead (<i>Copy</i>, run it on the VSC);{' '}
              <i>Command for the VSC</i> shows it anytime. <i>⚙ Settings</i>: VSC host (an ssh alias of this computer, <code>login</code>),
              user (empty: from <code>~/.ssh/config</code>), VSC folder (empty: the VSC's own <code>$FLYHOSTEL_VIDEOS</code>, read at each
              check), this computer's name on the VSC (for the pull command) and the hours one Connect to VSC lasts.</li>
            <li><b>Segmentation settings</b> (<i>Settings ▸</i> on a row, <i>arena K</i> for the arenas cropped out of an arena
              experiment): <b>Propose with roi-proposer</b> writes <code>&lt;date&gt;.toml</code> and <code>landmarks.toml</code>{' '}
              (<code>arenas.toml</code> for an arena experiment): ROIs found by its model, the other settings copied from the latest
              experiment recorded with the same camera. They are marked <i>AI proposed</i> until saved here.{' '}
              <b>Split into N arenas → Make arenas.toml</b> (whole recordings only) opens a new, unsaved{' '}
              <code>arenas.toml</code> with one ellipse per arena (the regions the recording is cropped into): found on the frame
              shown when the arena detector finds exactly N, otherwise laid out on a grid for you to adjust. <b>Size − / +</b>{' '}
              under the ROI list shrinks / grows the selected ROI (or all of them) by the given % around its center. Adjust them as in
              idtrackerai's segmentation app: <b>Regions of interest</b> (+ Add: + / − polygon or ellipse, click points on the frame,
              Enter; click a ROI to highlight it, ↑ ↓ ✕ to move or delete it, double click to edit its text), <b>number of
              animals</b>, <b>intensity thresholds</b> (dark animals: pixels below <i>max</i>) and <b>area thresholds</b>. The frame
              shows the ROIs in red and, in blue, the blobs idtrackerai would find with these settings; the box under the thresholds
              turns red when their number is not the number of animals. Check several frames (Random, ←/→, chunk, or type a <i>Frame</i> or <i>Chunk</i> above the image and press Enter).{' '}
              <b>Save</b> (Ctrl+S) writes the file (the previous version goes to <code>toml_backups/</code>) and converts{' '}
              <code>&lt;date&gt;.toml</code> into the <code>&lt;date&gt;.conf</code> tracking and preprocess-sample read.
              On an <i>analyzed</i> experiment (it has a database) Save, and Propose with overwrite, ask for confirmation first:
              the existing tracking was made with the old settings.</li>
            <li><b>GPU queue</b> (below Running now): the crops waiting for GPU memory, see <a href="#help-gpu-queue">GPU queue</a>.</li>
            <li><b>Crop arenas</b> (whole recordings with a saved <code>arenas.toml</code>): puts{' '}
              <code>imgstore-crop-arenas --input metadata.yaml --arenas arenas.toml --jobs 4 --gpu --size 1024</code> in the
              GPU queue, which runs it in the background when the GPU has room (<i>Cancel</i> while it waits; it survives server restarts): one recording per arena in <code>arenas/1</code>, <code>arenas/2</code>, …,
              whose settings roi-proposer then proposes. Progress in chunks and <code>crop_arenas.log</code>; the arena buttons open
              an arena's settings in the editor. Running it again overwrites the arena folders (you are asked first); <b>Resume</b>
              (<code>--resume</code>, shown once <code>arenas/</code> holds folders, highlighted when the last run did not finish) only
              crops the chunks not done for every arena, after deleting the files of the ones left incomplete. A run that was
              killed or filled the drive leaves empty or truncated arena videos (roi-proposer then fails with <i>moov atom not
              found</i>): the card lists the chunks missing, with the space they need, and an arena of that recording shows
              <i>Crop of this arena</i> with <i>Resume crop of …</i>; <i>Propose</i> on such an arena is refused until it is done.</li>
            <li><b>preprocess-sample</b>: checks the saved <code>.conf</code> on a sample of frames of every chunk (default: 20 per
              chunk, up to chunk 299) and lists the frames where the blobs are not the number of animals in{' '}
              <code>preprocess_sample.csv</code>. It runs for hours in the background (also after a server restart; <i>Stop</i> ends it).
              The strip shows the problematic frames per chunk and the table lists them; click one to see it in the editor with the
              CSV's blob centres marked in orange. A few frames with fewer blobs are flies touching each other; many, or frames with
              more blobs, mean the thresholds or ROIs need changing. It also runs in an arena (<code>…/arenas/K</code>): there
              it reads <code>K.conf</code>, a copy of the arena's <code>&lt;date&gt;.conf</code> made when its toml is saved and before
              each run.</li>
            <li><b>idtrackerai pipeline</b>: the experiment's rows in the idtrackerai pipeline's <code>idtrackerai.csv</code>{' '}
              (<code>basedir,mark,note</code>; the next nextflow run takes the rows marked <code>1</code>). <i>+ Add to
              idtrackerai.csv</i> opens a dialog with the mark (1 = next run, NEXT / LATER / ? = planned, or any text) and the
              note (OK by default), the checks (the files the pipeline needs: a row marked 1 without one would stop the whole
              run, so it is refused; settings saved; preprocess-sample finished and how many chunks had problems; already
              analyzed; other rows marked 1) and the exact line it writes. <i>Edit</i> / <i>Remove</i> change a row the same way.
              Nothing is written until you confirm; if the file changed in the meantime you are asked to check again. Each
              change keeps a copy of the file before it and is logged with your name. Allowed from a browser on the server
              and for the logins listed in <code>VALIDATOR_PIPELINE_USERS</code> (by default the app's login), so also from
              a phone once signed in.</li>
          </ul>
        </Section>

        <Section id="help-touch" title="Phones & tablets">
          <p>
            The app adapts to the screen: on a phone the settings of the top bar (Tracking, Validated tracking,
            theme, sign out) are behind the <i className="fa fa-bars" /> button, the tabs are one row you swipe
            sideways (it stays at the top while you scroll), side panels move below the frame and some tables
            show one card per row. Keyboard shortcuts have buttons on the screen.
          </p>
          <ul>
            <li>
              <b>Group viewer.</b> Swipe left / right on the frame to step forward / back (one swipe step = the
              playback framerate in frames, as a mouse wheel notch); pinch with two fingers to zoom, then drag
              with one to move; double tap zooms in / back to the whole frame (also the <b>×</b> button); press
              and hold to show the magnifier where your finger is (unless <i>Magnifying glass</i> is unticked). Up / down still scrolls the page. The slider and
              play / step buttons sit right under the frame; the <b>Tracking</b> table is folded (tap its title to
              open it; the browser remembers it, on a computer it starts open).
            </li>
            <li>
              <b>Annotate.</b> Tap a box to select it, drag it to move it, drag its edges or corners to resize it,
              drag outside the boxes to pan, two fingers to zoom. <b>New shape</b> then drag draws a box. The bar
              under the frame steps frames, labels the selected box, selects the next box, deletes, undoes and
              saves (<b>Save ▶</b> = Enter).
            </li>
            <li>
              <b>Data collector → Segmentation settings.</b> While drawing a region, tap to add a point, press and
              hold to remove the nearest one; two fingers zoom, one pans, double tap fits the frame.
            </li>
            <li>
              <b>Console.</b> On a phone it stays folded when a job starts (its bar says how many run): tap it to
              see the progress.
            </li>
          </ul>
        </Section>

        <Section id="help-keys" title="Keyboard & mouse">
          <p className="help-note">Shortcuts are ignored while you type in a text box.</p>
          <div className="help-keys-grid">
            {SHORTCUTS.map(([group, rows]) => (
              <table key={group} className="help-keys">
                <caption>{group}</caption>
                <tbody>
                  {rows.map(([keys, what], i) => (
                    <tr key={i}><td>{keys}</td><td>{what}</td></tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        </Section>

        <Section id="help-glossary" title="Glossary">
          <dl className="help-glossary">
            <dt>Frame number</dt>
            <dd>Frames counted from the start of the recording (chunk 0).</dd>
            <dt>Chunk</dt>
            <dd>The recording is stored in chunks of fixed length (usually 5 min); <i>Frm idx</i> is the frame within its chunk.</dd>
            <dt>ZT</dt>
            <dd>Zeitgeber time: time since lights-on (ZT0) of the first day. ZT seconds keep counting on later days.</dd>
            <dt>Identity</dt>
            <dd>The fly number idtrackerai assigns for the whole experiment. 0 means not identified.</dd>
            <dt>Local identity / fragment</dt>
            <dd>idtrackerai's identity within one chunk, and the stretch of frames where a fly was followed without ambiguity.</dd>
            <dt>Rejection</dt>
            <dd>A frame flagged for review by the interaction analysis.</dd>
            <dt>Validated tracking</dt>
            <dd>Tables corrected after review (<code>_VAL</code> suffix), as opposed to the raw tracking.</dd>
            <dt>Bout / burst</dt>
            <dd>A candidate proboscis extension, and a group of bouts close in time.</dd>
          </dl>
        </Section>
      </div>
    </div>
  );
}
