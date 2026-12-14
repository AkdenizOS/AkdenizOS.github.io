import { execFileSync } from "node:child_process";

const categories = new Map([
  ["bug", { labels: ["🐞 Bug"], type: "Bug" }],
  ["new-feature", { labels: ["✨ New feature"], type: "Feature" }],
  ["map-improvements", { labels: ["🗺️ Map improvements"], type: "Task" }]
]);

export function campusCategory(title) {
  return categories.get(/^([a-z-]+):/i.exec(title)?.[1].toLowerCase());
}

export function classifyIssue(number) {
  const endpoint = "repos/AkdenizOS/AkdenizOS.github.io/issues/" + number;
  const api = (...args) => JSON.parse(execFileSync("gh", ["api", ...args], { encoding: "utf8" }));
  const issue = api(endpoint);
  const category = campusCategory(issue.title) ?? [...categories.values()].find(({ labels }) =>
    issue.labels.some(item => item.name === labels[0]));
  if (!category || issue.pull_request) return;
  const [label] = category.labels;
  if (!issue.labels.some(item => item.name === label)) {
    api(endpoint + "/labels", "-X", "POST", "-f", "labels[]=" + label);
  }
  if (!issue.type) {
    const updated = api(endpoint, "-X", "PATCH", "-f", "type=" + category.type);
    if (updated.type?.name !== category.type) throw new Error("Issue type was not applied");
  }
}
