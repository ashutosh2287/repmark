import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function verifyWalkFlow(page) {
  const stored = new Map();
  await page.route("**/rest/v1/walking_activity*", async (route) => {
    const req = route.request(),
      query = new URL(req.url()).searchParams;
    const id = query.get("id")?.replace(/^eq\./, "");
    if (req.method() === "POST" || req.method() === "PATCH") {
      const record = req.postDataJSON();
      stored.set(record.id, record);
      return route.fulfill({ status: req.method() === "POST" ? 201 : 200, json: [{ id: record.id }] });
    }
    if (query.get("limit") === "0") return route.fulfill({ json: [] });
    return route.fulfill({ json: id ? (stored.has(id) ? [stored.get(id)] : []) : [...stored.values()] });
  });
  await page.evaluate(() => {
    let watchId = 0;
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        watchPosition(success) {
          const id = ++watchId;
          const timestamp = Date.now();
          for (let n = 0; n < 4; n++)
            success({
              coords: { latitude: 1, longitude: 1 + n * 0.0001, accuracy: 4 },
              timestamp: timestamp + n * 5000,
            });
          return id;
        },
        clearWatch() {},
      },
    });
  });
  await page.getByRole("button", { name: "Start run" }).click();
  await page.getByRole("img", { name: /Live walking route/ }).waitFor();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page.getByRole("button", { name: "Finish activity" }).click();
  assert.equal(await page.getByLabel("Sport",{exact:true}).inputValue(),"Run");
  await page.getByLabel("Sport",{exact:true}).selectOption("Hike");
  await page.getByLabel("Activity title").fill("Fixture riverside walk");
  await page.getByRole("button", { name: "Save activity" }).click();
  await page.getByRole("heading", { name: "Fixture riverside walk" }).waitFor();
  await page.getByRole("img", { name: /Recorded walking route/ }).waitFor();
  await page.getByRole("heading", { name: "Kilometre splits" }).waitFor();
  await page.getByRole("button", { name: "Create stats story" }).click();
  await page.waitForFunction(() => !document.body.innerText.includes("pending sync"));
  assert.ok(stored.size === 1);
  assert.equal([...stored.values()][0].walk_details.sport,"Hike");
  assert.doesNotMatch(JSON.stringify([...stored.values()]), /"latitude"|"longitude"/);
  assert.equal(await page.getByLabel("Include route outline").isChecked(), false);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save PNG" }).click();
  const png = await readFile(await (await download).path());
  assert.equal(png.toString("ascii", 1, 4), "PNG");
  const optIn = page.waitForResponse(
    (res) => res.url().includes("/walking_activity") && res.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Sync route to my account" }).click();
  await optIn;
  assert.ok([...stored.values()][0].walk_details.sharedRoute.length > 1);
  const optOut = page.waitForResponse(
    (res) => res.url().includes("/walking_activity") && res.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Remove route from cloud" }).click();
  await optOut;
  assert.equal([...stored.values()][0].walk_details.sharedRoute, undefined);
  await page.getByRole("button", { name: /Activity history/ }).click();
  const json = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export activity" }).click();
  assert.doesNotMatch(await readFile(await (await json).path(), "utf8"), /"latitude"|"longitude"/);
  console.log("PASS walk start, pause, resume, private route, review, splits, saved detail and PNG");
}
