/* Reads files of the course repo from its main branch, so a push there updates the pages without a commit here.
   jsDelivr covers GitHub's per-IP rate limit, which a whole class on the campus network can hit; its copy can lag by hours. */
window.courseRepo = (() => {
  "use strict";
  const NAME = "AkdenizOS/CSE-483-Entrepreneurship";
  const HOSTS = [`https://raw.githubusercontent.com/${NAME}/main/`, `https://cdn.jsdelivr.net/gh/${NAME}@main/`];

  // Resolves to the file's text and the address of the host that answered.
  async function read(file) {
    for (const host of HOSTS) {
      try {
        // no-cache revalidates by ETag, so a reload shows changes without waiting for the browser's copy to expire.
        const response = await fetch(host + file, { cache: "no-cache" });
        if (response.ok) return { text: await response.text(), host };
      } catch (e) { /* try the next source */ }
    }
    throw new Error("no source answered");
  }
  const json = async (file) => JSON.parse((await read(file)).text);

  return {
    page: `https://github.com/${NAME}/blob/main/`,
    read,
    // The quiz pool (it also holds the topic list) and the extra questions.
    questions: () => Promise.all([json("exams/2026-2027-quiz-havuzu/sorular.json"), json("exams/2026-2027-ek-sorular/sorular.json")]),
  };
})();
