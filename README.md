<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/linework-logo-on-light.svg">
    <img src="assets/brand/linework-logo.svg" alt="Linework" width="280">
  </picture>
</p>

<p align="center"><b>Patent drawings from what you already have.</b><br>Turn sketches, photos and 3D models into patent-style line drawings with reference numerals, then export a PDF laid out to the filing margins. It all runs in your browser.</p>

<p align="center">
  <a href="https://amancollective.github.io/linework/"><b>Open Linework</b></a> ·
  <a href="#how-to-use-it">How to use it</a> ·
  <a href="#run-your-own-copy">Run your own copy</a> ·
  <a href="#what-the-pdf-follows">What the PDF follows</a>
</p>

![A pencil sketch of a mug turned into clean line art, and two finished sheets of a travel mug drawn from a 3D model, with numbered parts and figure labels](docs/example.png)

## What it does

Every patent application needs drawings, and getting them usually means sending sketches to a drafting service, waiting days, marking corrections and waiting again. Linework gives you a first set in one sitting, from files you already have:

- **Sketches** lose the paper colour, shadows and specks, and keep the pen and pencil lines.
- **Photos** become clean outlines of the object.
- **3D models** (STL files from any CAD program) are drawn from the sides you pick: isometric, front, back, sides, top and bottom, with hidden lines removed. Each view goes on its own sheet.
- **Reference numerals** belong to parts, not sheets. Name a part once, place it on each sheet, and renumber the whole set 10, 12, 14… in one click.
- **PDF export** with the margins, numeral sizes, sheet numbers ("1/3") and figure labels ("FIG. 1") the US rules ask for. You can also export any sheet as SVG to finish in a drawing program.
- **Private.** Your files are read and drawn inside your browser tab. Nothing is uploaded anywhere, which matters for an invention that isn't filed yet.

Linework makes drawings; it doesn't give legal advice. You, or your patent attorney or agent, should check every sheet against the rules of the office you're filing with.

## How to use it

1. Open **[Linework](https://amancollective.github.io/linework/)**. Press **Try the example** to see a finished set for a made-up travel mug.
2. Press **Add a file**, or drop files on the page:
   - **A sketch or photo** (PNG, JPG, WebP). Under **This sheet**, choose **Sketch** or **Photo**, then use **Detail** for more or fewer lines and **Line thickness** to make them bolder.
   - **An STL file.** Pick which views to draw. **Sharp edges to draw** sets how sharp a bend must be to get a line; lower it to show more edges, raise it for a cleaner look.
3. Under **Reference numerals**, press **Add a part** and type its name. Press **Place**, then click the part on the drawing. The numeral and its lead line appear just outside the drawing.
4. Drag a numeral, or the dot at the end of its line, to move it. With a numeral selected, the arrow keys nudge it (hold Shift for bigger steps) and Delete removes it from that sheet.
5. Choose **US Letter** or **A4** and press **Download PDF**. Linework lists anything to check first, like a part that isn't on any sheet or two parts sharing a numeral.

Your work is kept in this browser as you go. **Save project** downloads a `.linework.json` file you can open on another computer or keep with the case. Saved projects keep the finished drawings but not the original files, so to change a sheet's tracing settings later, add the file again.

### Getting the best results

- **Sketches:** dark pen on plain paper, photographed straight on in even light. Linework evens out shadows, but it can't add lines that aren't there.
- **Photos:** a plain background and a single object work best. Busy backgrounds and strong textures turn into extra lines; lower **Detail** to drop them.
- **3D models:** export STL in your CAD program's usual units. Fine detail like threads and text makes busy drawings, so hide it before exporting if you don't need it. Where two separate bodies meet (say, a handle pushed into a mug), the line where they join isn't drawn; merge them in CAD first if you need it.

## What the PDF follows

The layout follows the US rules for patent drawings, [37 CFR 1.84](https://www.ecfr.gov/current/title-37/section-1.84):

| Rule | What Linework does |
| --- | --- |
| Paper | US Letter (21.6 × 27.9 cm) or A4. |
| Margins | At least 2.5 cm top, 2.5 cm left, 1.5 cm right, 1.0 cm bottom. Nothing is drawn in them. |
| Black and white | All lines and text are pure black on white. Sketches and photos become 1-bit line art, with no grey. |
| Numerals | Helvetica at 14 pt, so digits are about 0.36 cm tall (the rule asks for at least 0.32 cm). One numeral per part across all sheets. |
| Lead lines | A thin straight line from each numeral to its part, starting clear of the numeral. |
| Sheet numbers | "1/3", "2/3" and so on, centred at the top inside the margins, when there's more than one sheet. |
| Figure labels | "FIG. 1", "FIG. 2" and so on under each drawing, larger than the numerals. |

Other offices (the EPO, WIPO, UKIPO and others) have similar but not identical rules. A4 with these margins fits most of them, but check before filing.

## Run your own copy

Linework is a folder of plain HTML, CSS and JavaScript, with no build step, no server code and no dependencies. Put the `app` folder on any static web host and it works.

### Netlify, in a few clicks

[![Deploy to Netlify](https://www.netlify.com/img/deploy/button.svg)](https://app.netlify.com/start/deploy?repository=https://github.com/amancollective/linework)

Press the button, sign in to Netlify (a free account is fine) and press **Deploy**. `netlify.toml` tells it to serve the `app` folder.

### GitHub Pages

Fork this repository, then in your fork go to **Settings > Pages** and set **Source** to **GitHub Actions**. The workflow in `.github/workflows/pages.yml` publishes the app on every push.

### On your own computer

You need [Node.js](https://nodejs.org) 22 or newer, only to run a small local server.

```bash
git clone https://github.com/amancollective/linework.git
cd linework
npm run dev
```

Then open http://localhost:4321. There's nothing to install. Inside a firm's network, you can serve the `app` folder from any internal web server instead.

## Questions

**Are my files uploaded anywhere?** No. Linework has no server. Files are read by your browser and stay on your computer. The page loads no scripts, fonts or trackers from other sites, and its security settings stop it from sending data anywhere.

**Which 3D formats work?** STL, binary or text, which every CAD program can export. If you have STEP, IGES or a native CAD file, export it as STL first.

**Can it draw shading or hatching?** Not yet. Linework draws outlines and edges. You can export a sheet as SVG and add shading in a drawing program.

**Is it free?** Yes, with no paid version of this code.

## Want help?

Linework is made by **Aman Dudeja**. If you'd like it set up for your firm, or a drawing workflow built for your team, get in touch at **[amandudeja.com](https://amandudeja.com)**.

## Licence

Linework is released under the [MIT licence](LICENSE). You can use it, change it and build it into your own tools, including paid ones, as long as the licence notice stays with the code. We chose MIT so firms and drafting tools can adopt it without legal review of a copyleft licence.

The fonts are under the SIL Open Font Licence (see [app/fonts](app/fonts/README.md)). The example mug and sketch are made up for this project. The Linework name and logo identify this project; see [docs/brand.md](docs/brand.md) for how to use them.

## Contributing

Bug reports, ideas and fixes are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md).
