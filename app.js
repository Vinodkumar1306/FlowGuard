const $ = (id) => document.getElementById(id);
const src = $("src"),
  historyStack = [];
let timer,
  version = 0;
function showGuide(open) {
  $("workspace").hidden = open;
  $("guide").hidden = !open;
  $("infoTab").setAttribute("aria-pressed", String(open));
  $("reviewTab").setAttribute("aria-pressed", String(!open));
  window.scrollTo(0, 0);
  if (!open) syncLines();
}
$("infoTab").onclick = () => showGuide(true);
$("reviewTab").onclick = $("backReview").onclick = () => showGuide(false);
$("securityDemo").onclick = () => {
  showGuide(false);
  load(`name: Security review
on: push
permissions:
  contents: write
env:
  API_KEY: synthetic-demo-value
jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
`, "security-demo.yml");
};
function summarize(issues) {
  $("summary").textContent = issues.length + " finding" + (issues.length === 1 ? "" : "s");
  $("bars").replaceChildren();
  for (const level of ["High", "Medium", "Low"]) {
    const count = issues.filter(issue => issue.severity === level).length;
    const row = document.createElement("div");
    const bar = document.createElement("progress");
    bar.max = issues.length || 1;
    bar.value = count;
    bar.setAttribute("aria-label", level);
    row.append(level, bar, String(count));
    $("bars").append(row);
  }
}
function load(value, name) {
  if (src.value) historyStack.push([src.value, $("name").textContent]);
  src.value = value;
  $("name").textContent = name;
  update();
}
async function example() {
  load(await (await fetch("./example.yml")).text(), "checkout-ci.yml");
}
$("reset").onclick = example;
$("undo").onclick = () => {
  const [v, n] = historyStack.pop();
  src.value = v;
  $("name").textContent = n;
  update();
};
$("open").onclick = () => $("file").click();
$("scan").onclick = () => update(true);
$("file").onchange = async (e) => {
  const file = e.target.files[0];
  if (file) load(await file.text(), file.name);
  e.target.value = "";
};
$("save").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([src.value]));
  a.download = $("name").textContent.replace(/\.ya?ml$/i, "") + ".reviewed.yml";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
function syncLines() {
  $("nums").style.height = src.clientHeight + "px";
  $("nums").scrollTop = src.scrollTop;
}
src.onscroll = syncLines;
new ResizeObserver(syncLines).observe(src);
src.oninput = () => {
  historyStack.length = 0;
  update();
};
async function review(source) {
  if (typeof FLOWGUARD_STATIC !== "undefined") return require("./engine").scan(source);
  const res = await fetch("/scan", {
    method: "POST",
    headers: { "Content-Type": "application/yaml" },
    body: source,
  });
  if (!res.ok) throw Error(await res.text());
  return res.json();
}
function update(manual = false) {
  const id = ++version,
    lines = src.value.split("\n");
  const numbers = lines.map((_, i) => i + 1);
  $("nums").textContent = numbers.join("\n");
  src.onscroll();
  $("count").textContent = lines.length + " lines";
  $("undo").disabled = !historyStack.length;
  $("save").disabled = true;
  $("results").replaceChildren();
  $("total").textContent = "…";
  $("status").textContent = "Checking…";
  $("summary").textContent = "Checking…";
  $("bars").replaceChildren();
  $("scan").disabled = true;
  $("scan").textContent = "Scanning…";
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      const issues = await review(src.value);
      if (id !== version) return;
      $("save").disabled = false;
      $("total").textContent = issues.length;
      $("status").textContent = "Scan complete";
      summarize(issues);
      if (!issues.length)
        $("results").innerHTML =
          '<article class="card"><label>✓ CHECKS PASSED</label><h2>No findings</h2><p>Review the resulting YAML and run your tests before merging.</p></article>';
      const marks = new Map();
      let active;
      for (const issue of issues) {
        const card = document
          .querySelector("template")
          .content.firstElementChild.cloneNode(true);
        const q = (s) => card.querySelector(s);
        card.dataset.rule = issue.id;
        const linked = [];
        function trace() {
          active?.forEach(el => el.classList.remove("traced"));
          active = [card, ...linked, ...linked.map(mark => mark.parentElement)];
          active.forEach(el => el.classList.add("traced"));
        }
        function linkLine(line, button, caption) {
          button.textContent = caption + " " + line + " ↗";
          button.onclick = () => {
            trace();
            const start = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
            src.focus();
            src.setSelectionRange(start, start + lines[line - 1].length);
            src.scrollTop = (line - 4) * 25;
            src.scrollIntoView({ block: "nearest" });
          };
          if (!marks.has(line)) marks.set(line, []);
          const row = marks.get(line);
          let mark = row.find(el => el.dataset.rule === issue.id);
          if (!mark) {
            mark = document.createElement("button");
            mark.className = "marker";
            mark.dataset.rule = mark.textContent = issue.id;
            mark.title = issue.severity + " · " + issue.title + " · Line " + line;
            mark.setAttribute("aria-label", mark.title);
            const targets = [];
            let index = 0;
            mark.onclick = () => targets[index++ % targets.length]();
            mark.addTarget = callback => targets.push(callback);
            row.push(mark);
          }
          if (!linked.includes(mark)) {
            linked.push(mark);
            mark.addTarget(() => {
              trace();
              card.scrollIntoView({ block: "nearest" });
              button.focus({ preventScroll: true });
            });
          }
        }
        q("label").textContent = issue.id + " · " + issue.scope;
        const badge = document.createElement("span");
        badge.className = "severity";
        badge.textContent = issue.severity;
        q("label").before(badge);
        q("h2").textContent = issue.title;
        q("p").textContent = issue.why;
        const primary = q(".line");
        if (issue.triggerLine) {
          const links = document.createElement("div");
          links.className = "locations";
          const trigger = primary.cloneNode();
          links.append(primary, trigger);
          q("h2").after(links);
          linkLine(issue.line, primary, "Checkout line");
          linkLine(issue.triggerLine, trigger, "Trigger line");
        } else {
          linkLine(issue.line, primary, "Line");
        }
        if (!issue.fixed) {
          q(".review").textContent = "Manual review · Show line";
          q(".review").onclick = q(".line").onclick;
          $("results").append(card);
          continue;
        }
        q("pre").textContent = issue.preview;
        q(".review").onclick = () => {
          const hide = !q("pre").hidden;
          if (!hide) {
            trace();
            src.scrollTop = (issue.line - 4) * 25;
          }
          q("pre").hidden = q(".apply").hidden = hide;
          q(".review").textContent = hide ? "Review fix →" : "Close";
        };
        q(".apply").onclick = () => load(issue.fixed, $("name").textContent);
        $("results").append(card);
      }
      const gutter = $("nums");
      gutter.replaceChildren();
      let previous = 0;
      for (const line of [...marks.keys()].sort((a,b) => a-b)) {
        if (line > previous + 1)
          gutter.append(numbers.slice(previous, line - 1).join("\n") + "\n");
        const row = document.createElement("span");
        row.className = "marked-row";
        row.append(...marks.get(line), String(line));
        gutter.append(row, "\n");
        previous = line;
      }
      gutter.append(numbers.slice(previous).join("\n"));
      syncLines();
    } catch (e) {
      if (id === version) {
        $("total").textContent = "–";
        $("status").textContent = "Scan unavailable";
        $("summary").textContent = "Scan unavailable";
        $("results").textContent = e.message;
      }
    } finally {
      if (id === version) {
        $("scan").disabled = false;
        $("scan").textContent = "Scan YAML";
        if (manual) $("status").scrollIntoView({ block: "nearest" });
      }
    }
  }, manual ? 0 : 170);
}
example();
