"""Current-head check. Never check out PR code or interpret user text as commands."""
import json
import os
import re
from urllib.request import Request, urlopen

REPO = "samcorcos/lawn-of-the-ants"
FAMILIES = {"gemini", "chatgpt", "claude"}
PROTECTED = re.compile(
    r"^(?:\.github/|\.cargo/|\.claude/|tools/gates/|docs/ops/|infra/|"
    r"(?:AGENTS|GEMINI|CLAUDE|SECURITY)\.md$|LICENSE|(?:.*/)?(?:billing|deploy|security)/)"
)


def required(paths):
    roles = {"peer", "coherence"}
    for path in paths:
        if path.endswith(".rs") or path.endswith(("Cargo.toml", "Cargo.lock")):
            roles.add("simulation")
        for prefix, role in [
            ("crates/ai/", "balance"), ("docs/design.md", "biology"),
            ("species/", "biology"), ("crates/net/", "network"),
            ("crates/client/", "visual"), ("assets/", "visual"),
        ]:
            if path.startswith(prefix):
                roles.add(role)
    return roles


def evaluate(pr, files, comments):
    labels = {item["name"] for item in pr["labels"]}
    authors = {label[7:] for label in labels if label.startswith("author:")}
    default = pr["base"]["repo"]["default_branch"]
    if pr["base"]["ref"] != default or pr["state"] != "open" or pr["draft"]:
        return f"Waiting for a ready PR against {default}"
    if not authors or not authors <= FAMILIES:
        return "Missing or unknown author family"
    if labels & {"changes-requested", "status:handoff"}:
        return "Unresolved changes or handoff"
    if len(files) != pr["changed_files"] or not files:
        return "Incomplete changed file list"
    paths = {f[k] for f in files for k in ("filename", "previous_filename") if k in f}
    fenced = (pr["user"]["login"] != "samcorcos" or
              (pr["head"]["repo"] or {}).get("full_name") != REPO or
              any(PROTECTED.match(p) for p in paths) or "needs-human" in labels)
    sha = pr["head"]["sha"]
    needed = required(paths)
    if fenced:
        needed.add("maintainer")
    votes = {}
    for comment in sorted(comments, key=lambda c: (c["updated_at"], c["id"])):
        if comment["user"]["login"] != "samcorcos":
            continue
        lines = comment["body"].strip().splitlines()
        if not lines:
            continue
        match = re.fullmatch(r"Lawn review: (gemini|chatgpt|claude|human) at " + re.escape(sha), lines[0])
        if not match or match[1] in authors:
            continue
        family = match[1]
        if "" not in lines:
            continue
        split = lines.index("")
        if len(" ".join(lines[split+1:]).strip()) < 20:
            continue
        for line in lines[1:split]:
            role, _, vote = line.partition(": ")
            if role in needed and vote in {"PASS", "FAIL"}:
                if (role == "maintainer") == (family == "human"):
                    votes[family, role] = vote
    if "FAIL" in votes.values():
        return "Outstanding negative verdict"
    missing = needed - {role for _, role in votes}
    return "Waiting for " + ", ".join(sorted(missing)) if missing else ""


def api(path, payload=None, method=None):
    request = Request("https://api.github.com/repos/" + REPO + path,
                      headers={"Authorization": "Bearer " + os.environ["GH_TOKEN"],
                               "Content-Type": "application/json"},
                      data=json.dumps(payload).encode() if payload else None, method=method)
    with urlopen(request, timeout=25) as response:
        return json.load(response)


def pages(path):
    result = []
    while True:
        batch = api(f"{path}?per_page=100&page={len(result)//100+1}")
        result.extend(batch)
        if len(batch) < 100:
            return result


def main():
    assert os.environ["GITHUB_REPOSITORY"] == REPO
    number = int(os.environ["PR"])
    path = f"/pulls/{number}"
    pr = api(path)
    check = api("/check-runs", {"name": "peer-review", "head_sha": pr["head"]["sha"],
                               "status": "in_progress"})
    reason = evaluate(pr, pages(path + "/files"), pages(f"/issues/{number}/comments"))
    print(reason or "All required verdicts present")
    api("/check-runs/" + str(check["id"]), {
        "status": "completed", "conclusion": "failure" if reason else "success",
        "output": {"title": reason or "Required reviews passed",
                   "summary": "See docs/ops/heartbeat.md for the current-head review format."}
    }, method="PATCH")


if __name__ == "__main__":
    main()
