<script>
    import { onMount } from "svelte";

    let entries = $state([]);
    let running = $state(null);
    let projects = $state([]);
    let now = $state(Date.now());

    let fromDate = $state("");
    let toDate = $state("");
    let billableOnly = $state(false);
    let selectedProjects = $state([]);

    let renameProjFrom = $state("");
    let renameProjTo = $state("");
    async function renameProject() {
        const to = renameProjTo.trim();
        if (!renameProjFrom || !to) return;
        await window.api.renameProject(renameProjFrom, to);
        selectedProjects = selectedProjects.map((p) =>
            p === renameProjFrom ? to : p,
        );
        renameProjFrom = "";
        renameProjTo = "";
        await refresh();
    }

    const dayStart = (s) => {
        const [y, m, d] = s.split("-").map(Number);
        return new Date(y, m - 1, d).getTime();
    };
    const dayEnd = (s) => {
        const [y, m, d] = s.split("-").map(Number);
        return new Date(y, m - 1, d + 1).getTime() - 1;
    };

    async function refresh() {
        // build a plain object (state proxies can't be sent over IPC)
        const filters = {
            from: fromDate ? dayStart(fromDate) : null,
            to: toDate ? dayEnd(toDate) : null,
            billable: billableOnly,
            projects: [...selectedProjects],
        };
        [entries, running, projects] = await Promise.all([
            window.api.list(filters),
            window.api.running(),
            window.api.projects(),
        ]);
    }

    // re-query whenever a filter changes
    $effect(() => {
        refresh();
    });

    onMount(() => {
        const t = setInterval(() => (now = Date.now()), 1000);
        return () => clearInterval(t);
    });

    const durationMs = (e) => (e.end_time ?? now) - e.start_time;
    const totalMs = $derived(
        entries.reduce((sum, e) => sum + durationMs(e), 0),
    );

    function fmtClock(ms) {
        const s = Math.max(0, Math.floor(ms / 1000));
        const h = String(Math.floor(s / 3600)).padStart(2, "0");
        const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
        const sec = String(s % 60).padStart(2, "0");
        return `${h}:${m}:${sec}`;
    }
    const fmtDate = (ms) => new Date(ms).toLocaleString();
    const fmtDay = (ms) =>
        new Date(ms).toLocaleDateString(undefined, { weekday: "short" });

    async function start() {
        await window.api.start();
        await refresh();
    }
    async function stop() {
        await window.api.stop();
        await refresh();
    }
    async function save(e) {
        await window.api.update(e.id, {
            name: e.name,
            project: e.project,
            billable: !!e.billable,
            start_time: e.start_time,
            end_time: e.end_time,
        });
        await refresh();
    }

    const pad = (n) => String(n).padStart(2, "0");
    function toInput(ms) {
        const d = new Date(ms);
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    }
    function setTime(e, field, value) {
        const ms = new Date(value).getTime();
        if (!Number.isNaN(ms)) e[field] = ms;
        save(e); // invalid or rejected changes snap back on refresh
    }
    async function remove(id) {
        await window.api.remove(id);
        await refresh();
    }
    function clearFilters() {
        fromDate = "";
        toDate = "";
        billableOnly = false;
        selectedProjects = [];
    }
</script>

<main>
    <!-- Running banner / start button -->
    {#if running}
        <section class="running">
            <div class="live">
                <span class="dot"></span> Recording
                <strong class="clock"
                    >{fmtClock(now - running.start_time)}</strong
                >
            </div>
            <div class="fields">
                <input
                    placeholder="What are you working on?"
                    bind:value={running.name}
                    onchange={() => save(running)}
                />
                <input
                    placeholder="Project"
                    list="project-list"
                    bind:value={running.project}
                    onchange={() => save(running)}
                />
                <input
                    type="datetime-local"
                    step="1"
                    title="Start time"
                    value={toInput(running.start_time)}
                    onchange={(ev) =>
                        setTime(running, "start_time", ev.currentTarget.value)}
                />
                <label
                    ><input
                        type="checkbox"
                        bind:checked={running.billable}
                        onchange={() => save(running)}
                    /> Billable</label
                >
            </div>
            <button class="stop" onclick={stop}>■ Stop</button>
        </section>
    {:else}
        <section class="idle">
            <button class="play" onclick={start}>▶ Start</button>
            <span>Nothing recording</span>
        </section>
    {/if}

    <datalist id="project-list">
        {#each projects as p}<option value={p}></option>{/each}
    </datalist>

    <!-- Filters -->
    <section class="filters">
        <label>From <input type="date" bind:value={fromDate} /></label>
        <label>To <input type="date" bind:value={toDate} /></label>
        <label
            ><input type="checkbox" bind:checked={billableOnly} /> Billable only</label
        >
        <div class="projects">
            Projects:
            {#each projects as p}
                <label class="chip"
                    ><input
                        type="checkbox"
                        value={p}
                        bind:group={selectedProjects}
                    />
                    {p}</label
                >
            {:else}
                <em>none yet</em>
            {/each}
        </div>
        <div>
            Rename:
            <select bind:value={renameProjFrom}>
                <option value="">project…</option>
                {#each projects as p}<option value={p}>{p}</option>{/each}
            </select>
            →
            <input placeholder="new name" bind:value={renameProjTo} />
            <button onclick={renameProject}>Rename</button>
        </div>
        <button onclick={clearFilters}>Clear filters</button>
    </section>

    <!-- Total -->
    <section class="total">
        <strong>{(totalMs / 3600000).toFixed(2)} hours</strong>
        <span
            >across {entries.length} record{entries.length === 1
                ? ""
                : "s"}</span
        >
    </section>

    <!-- List -->
    <table>
        <thead>
            <tr>
                <!-- <th>ID</th> -->
                <th>Name</th>
                <th>Project</th>
                <th>Start</th>
                <th>End</th>
                <th>Duration</th>
                <th>Billable</th>
                <th></th>
            </tr>
        </thead>
        <tbody>
            {#each entries as e (e.id)}
                <tr class:active={e.end_time === null}>
                    <!-- <td>{e.id}</td> -->
                    <td
                        ><input
                            bind:value={e.name}
                            onchange={() => save(e)}
                        /></td
                    >
                    <td
                        ><input
                            list="project-list"
                            bind:value={e.project}
                            onchange={() => save(e)}
                        /></td
                    >
                    <td>
                        <div class="when">
                            <span class="dow">{fmtDay(e.start_time)},</span>
                            <input
                                type="datetime-local"
                                step="1"
                                value={toInput(e.start_time)}
                                onchange={(ev) =>
                                    setTime(
                                        e,
                                        "start_time",
                                        ev.currentTarget.value,
                                    )}
                            />
                        </div>
                    </td>
                    <td>
                        {#if e.end_time}
                            <input
                                type="datetime-local"
                                step="1"
                                value={toInput(e.end_time)}
                                onchange={(ev) =>
                                    setTime(
                                        e,
                                        "end_time",
                                        ev.currentTarget.value,
                                    )}
                            />
                        {:else}
                            running…
                        {/if}
                    </td>
                    <td>{fmtClock(durationMs(e))}</td>
                    <td
                        ><input
                            type="checkbox"
                            checked={!!e.billable}
                            onchange={(ev) => {
                                e.billable = ev.currentTarget.checked;
                                save(e);
                            }}
                        /></td
                    >
                    <td><button onclick={() => remove(e.id)}>✕</button></td>
                </tr>
            {:else}
                <tr><td colspan="7" class="empty">No records match.</td></tr>
            {/each}
        </tbody>
    </table>
</main>

<style>
    :global(body) {
        font-family: system-ui, sans-serif;
        margin: 0;
        background: #f6f6f8;
        color: #222;
    }
    main {
        max-width: 1000px;
        margin: 0 auto;
        padding: 16px;
    }
    section {
        margin-bottom: 14px;
    }
    input {
        font: inherit;
        padding: 4px 6px;
    }
    button {
        font: inherit;
        padding: 6px 12px;
        cursor: pointer;
    }

    .running {
        display: flex;
        gap: 16px;
        align-items: center;
        background: #e63946;
        color: #fff;
        padding: 14px 16px;
        border-radius: 8px;
    }
    .running .fields {
        display: flex;
        gap: 8px;
        align-items: center;
        flex: 1;
    }
    .running .fields input[placeholder] {
        flex: 1;
    }
    .live {
        display: flex;
        align-items: center;
        gap: 8px;
        white-space: nowrap;
    }
    .clock {
        font-size: 1.4em;
        font-variant-numeric: tabular-nums;
    }
    .dot {
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: #fff;
        animation: pulse 1s infinite;
    }
    @keyframes pulse {
        50% {
            opacity: 0.2;
        }
    }
    .stop {
        background: #fff;
        color: #e63946;
        border: 0;
        border-radius: 6px;
        font-weight: 700;
    }

    .idle {
        display: flex;
        gap: 12px;
        align-items: center;
        background: #fff;
        padding: 14px 16px;
        border-radius: 8px;
    }

    .when {
        display: flex;
        align-items: center;
        gap: 2px;
        white-space: nowrap;
    }
    .dow {
        width: 2em;
        font-weight: 600;
        color: #555;
    }
    td .when input[type="datetime-local"] {
        width: auto;
    }

    .play {
        background: #2a9d8f;
        color: #fff;
        border: 0;
        border-radius: 6px;
        font-weight: 700;
    }

    .filters {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        align-items: center;
        background: #fff;
        padding: 12px 16px;
        border-radius: 8px;
    }
    .projects {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
    }
    .chip {
        background: #eee;
        padding: 2px 8px;
        border-radius: 12px;
    }

    .total {
        font-size: 1.2em;
        display: flex;
        gap: 10px;
        align-items: baseline;
    }

    table {
        width: 100%;
        border-collapse: collapse;
        background: #fff;
        border-radius: 8px;
        overflow: hidden;
    }
    th,
    td {
        text-align: left;
        padding: 6px 8px;
        border-bottom: 1px solid #eee;
        font-size: 0.9em;
    }
    td input:not([type="checkbox"]) {
        width: 100%;
        box-sizing: border-box;
        border: 1px solid transparent;
        background: transparent;
    }
    td input:not([type="checkbox"]):focus {
        border-color: #aaa;
        background: #fff;
    }
    tr.active {
        background: #fff3f3;
    }
    .empty {
        text-align: center;
        color: #888;
        padding: 20px;
    }
</style>
