// Minimal browser-environment stub for running component modules under `node --test`.
// Deliberately dependency-free (matching the rest of the project) — this implements
// only the surface the components actually touch, not a general-purpose DOM.

// --- Canvas 2D context: accept every call, log it in `_calls` ---
//
// Each method call is recorded as { fn, args, fillStyle, strokeStyle } with
// the style in force at the time, so a test can ask "was a red rect drawn at
// x?" without a real canvas. Tests that care should clear `_calls` before
// the draw they want to inspect.

function makeCtx2d() {
    const target = { _calls: [] };
    return new Proxy(target, {
        get(target, prop) {
            if (prop in target) return target[prop];
            return (...args) => {
                target._calls.push({
                    fn: prop,
                    args,
                    fillStyle: target.fillStyle,
                    strokeStyle: target.strokeStyle,
                });
            };
        },
        set(target, prop, value) {
            target[prop] = value;
            return true;
        },
    });
}

// --- Element ---

class StubElement {
    constructor(tagName) {
        this.tagName = String(tagName).toUpperCase();
        this.children = [];
        this.parentNode = null;
        // Plain properties, plus the custom-property API the section grid uses
        // for its CSS variables; both read back through `style`.
        this.style = {
            setProperty(name, value) { this[name] = String(value); },
            getPropertyValue(name) { return this[name] || ''; },
            removeProperty(name) { delete this[name]; },
        };
        this.dataset = {};
        this.listeners = {};
        this._className = '';
        this.textContent = '';
        this.disabled = false;
        this.value = '';
        this.title = '';
        // Layout: stubs report a fixed, non-zero box so geometry code has something to work with.
        this.scrollLeft = 0;
        this.scrollTop = 0;
        this.clientWidth = 800;
        this.clientHeight = 600;
        this.offsetWidth = 100;
        this.offsetHeight = 20;
        this.offsetLeft = 0;
        if (this.tagName === 'CANVAS') {
            this.width = 300;
            this.height = 150;
            this._ctx = makeCtx2d();
        }
    }

    get className() { return this._className; }
    set className(v) { this._className = String(v); }

    get classList() {
        const self = this;
        const parts = () => self._className.split(/\s+/).filter(Boolean);
        return {
            add(...names) {
                const set = new Set(parts());
                names.forEach(n => set.add(n));
                self._className = [...set].join(' ');
            },
            remove(...names) {
                self._className = parts().filter(p => !names.includes(p)).join(' ');
            },
            toggle(name, force) {
                const has = parts().includes(name);
                const want = force === undefined ? !has : force;
                if (want) this.add(name); else this.remove(name);
            },
            contains(name) { return parts().includes(name); },
        };
    }

    set innerHTML(v) { if (v === '') this.children = []; }
    get innerHTML() { return ''; }

    getContext() { return this._ctx; }

    appendChild(child) {
        if (child.parentNode) child.parentNode.removeChild(child);
        child.parentNode = this;
        this.children.push(child);
        return child;
    }

    removeChild(child) {
        const i = this.children.indexOf(child);
        if (i >= 0) this.children.splice(i, 1);
        child.parentNode = null;
        return child;
    }

    remove() { if (this.parentNode) this.parentNode.removeChild(this); }

    insertBefore(node, ref) {
        const i = ref ? this.children.indexOf(ref) : -1;
        node.parentNode = this;
        if (i < 0) this.children.push(node);
        else this.children.splice(i, 0, node);
        return node;
    }

    insertAdjacentElement(_pos, node) { return this.appendChild(node); }

    addEventListener(type, fn) {
        (this.listeners[type] = this.listeners[type] || []).push(fn);
    }

    removeEventListener(type, fn) {
        const arr = this.listeners[type];
        if (!arr) return;
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
    }

    // Test helper: synchronously invoke handlers registered for `type`.
    //
    // Events carry stopPropagation/preventDefault and travel up the parent
    // chain, because components rely on both: a control inside a clickable
    // row stops the click so the row does not also act on it, and without
    // bubbling here a test could not tell whether it did. The walk stops at
    // the top of whatever tree the node is in — `document` is not a parent
    // in this stub, so document-level listeners are still only reached by
    // dispatching on the document itself.
    dispatch(type, event = {}) {
        const ev = { type, target: this, ...event };
        // Tests hand in their own no-op stopPropagation/preventDefault all
        // over the suite. Wrap rather than defer to them: a handler calling
        // stopPropagation must stop the walk here even when what it calls
        // is the test's stub, or the stub would quietly not model the one
        // thing the handler is relying on.
        const givenStop = typeof ev.stopPropagation === 'function' ? ev.stopPropagation : null;
        const givenPrevent = typeof ev.preventDefault === 'function' ? ev.preventDefault : null;
        ev._stopped = false;
        ev.stopPropagation = () => { ev._stopped = true; if (givenStop) givenStop.call(ev); };
        ev.preventDefault = () => { ev.defaultPrevented = true; if (givenPrevent) givenPrevent.call(ev); };
        let node = this;
        while (node) {
            ev.currentTarget = node;
            // A copy: a handler may add or remove listeners as it runs.
            for (const fn of (node.listeners && node.listeners[type] || []).slice()) fn(ev);
            if (ev._stopped) break;
            node = node.parentNode;
        }
        return ev;
    }

    get nextSibling() {
        const p = this.parentNode;
        if (!p) return null;
        const i = p.children.indexOf(this);
        return i >= 0 ? (p.children[i + 1] || null) : null;
    }

    scrollTo(xOrOpts, y) {
        const o = typeof xOrOpts === 'object' && xOrOpts ? xOrOpts : { left: xOrOpts, top: y };
        if (o.left != null) this.scrollLeft = o.left;
        if (o.top != null) this.scrollTop = o.top;
    }

    getBoundingClientRect() {
        return {
            left: 0, top: 0,
            right: this.offsetWidth, bottom: this.offsetHeight,
            width: this.offsetWidth, height: this.offsetHeight,
        };
    }

    _walk(out = []) {
        for (const c of this.children) { out.push(c); c._walk(out); }
        return out;
    }

    _matches(sel) {
        if (sel.startsWith('.')) return this.classList.contains(sel.slice(1));
        // [data-foo="bar"] / [name="x"] — the attribute selectors the
        // components use to find a rendered element by id.
        const attr = sel.match(/^\[([\w-]+)="([^"]*)"\]$/);
        if (attr) {
            const [, name, value] = attr;
            if (name.startsWith('data-')) {
                const key = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
                return this.dataset[key] === value;
            }
            return this.getAttribute(name) === value;
        }
        return this.tagName === sel.toUpperCase();
    }

    querySelectorAll(sel) {
        // Single class/tag/[attr="value"] selectors and comma lists are supported.
        const sels = sel.split(',').map(s => s.trim()).filter(Boolean);
        return this._walk().filter(el => sels.some(s => el._matches(s)));
    }

    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }

    closest(sel) {
        const sels = sel.split(',').map(s => s.trim()).filter(Boolean);
        let node = this;
        while (node) {
            if (sels.some(s => node._matches(s))) return node;
            node = node.parentNode;
        }
        return null;
    }

    contains(node) { return node === this || this._walk().includes(node); }
    focus() {}
    /** Real anchors have this, and it is how a download is triggered. */
    click() { this.dispatch('click', { target: this }); }

    setAttribute(name, value) { (this._attrs = this._attrs || {})[name] = String(value); }
    getAttribute(name) { return this._attrs && name in this._attrs ? this._attrs[name] : null; }
    removeAttribute(name) { if (this._attrs) delete this._attrs[name]; }
    hasAttribute(name) { return !!this._attrs && name in this._attrs; }
}

// --- localStorage ---

function makeLocalStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
        removeItem: (k) => map.delete(k),
        clear: () => map.clear(),
    };
}

/**
 * Install browser globals. Call once per test file, before dynamic-importing
 * the module under test. Returns handles the tests can poke at.
 */
export function installBrowserEnv() {
    const documentEl = new StubElement('body');
    const docListeners = {};

    const document = {
        body: documentEl,
        createElement: (tag) => new StubElement(tag),
        createTextNode: (text) => { const n = new StubElement('#text'); n.textContent = String(text); return n; },
        createRange: () => ({ selectNodeContents() {} }),
        getElementById: () => null,
        querySelector: (s) => documentEl.querySelector(s),
        querySelectorAll: (s) => documentEl.querySelectorAll(s),
        addEventListener: (t, fn) => { (docListeners[t] = docListeners[t] || []).push(fn); },
        removeEventListener: (t, fn) => {
            const arr = docListeners[t];
            if (!arr) return;
            const i = arr.indexOf(fn);
            if (i >= 0) arr.splice(i, 1);
        },
        _listeners: docListeners,
    };

    globalThis.document = document;
    globalThis.localStorage = makeLocalStorage();
    globalThis.window = globalThis;
    globalThis.getSelection = () => ({ removeAllRanges() {}, addRange() {} });
    globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
    globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0);
    globalThis.confirm = () => true;
    globalThis.CustomEvent = class { constructor(type, init) { this.type = type; Object.assign(this, init); } };
    if (!globalThis.addEventListener) globalThis.addEventListener = () => {};
    if (!globalThis.removeEventListener) globalThis.removeEventListener = () => {};
    if (!globalThis.dispatchEvent) globalThis.dispatchEvent = () => {};

    return { document, StubElement };
}

export { StubElement };

// --- Web MIDI stub ---

class StubMidiPort {
    constructor(id, name, type) {
        this.id = id;
        this.name = name;
        this.manufacturer = 'Stub';
        this.type = type;
        this.state = 'connected';
        this.onmidimessage = null;
        this.sent = [];       // [data, timestamp] of everything send()ed
    }

    send(data, timestamp) {
        this.sent.push([Array.from(data), timestamp]);
    }

    // Test helper: deliver an inbound message to whoever is listening.
    receive(data, timeStamp = 0) {
        if (this.onmidimessage) this.onmidimessage({ data: Uint8Array.from(data), timeStamp });
    }
}

class StubMidiAccess {
    constructor(inputs, outputs, sysexEnabled) {
        this.inputs = new Map(inputs.map(p => [p.id, p]));
        this.outputs = new Map(outputs.map(p => [p.id, p]));
        this.sysexEnabled = sysexEnabled;
        this.onstatechange = null;
    }
}

/**
 * Install `navigator.requestMIDIAccess`. Returns handles for driving the fake
 * devices. Pass `{ supported: false }` to simulate Safari.
 */
export function installMidiStub({ supported = true, grant = true, inputs = ['In A'], outputs = ['Out A'] } = {}) {
    const handles = {
        requests: [],        // the opts each requestMIDIAccess() was called with
        inputs: inputs.map((n, i) => new StubMidiPort('in' + i, n, 'input')),
        outputs: outputs.map((n, i) => new StubMidiPort('out' + i, n, 'output')),
        access: null,
        grant,
    };

    if (!globalThis.navigator) globalThis.navigator = {};
    if (!supported) {
        delete globalThis.navigator.requestMIDIAccess;
        return handles;
    }

    globalThis.navigator.requestMIDIAccess = (opts = {}) => {
        handles.requests.push(opts);
        if (!handles.grant) return Promise.reject(new Error('Permission denied'));
        // A real upgrade hands back fresh port objects, which is exactly the
        // case that used to strand the input listener — model it faithfully.
        handles.inputs = handles.inputs.map(p => Object.assign(new StubMidiPort(p.id, p.name, 'input'), { sent: p.sent }));
        handles.outputs = handles.outputs.map(p => Object.assign(new StubMidiPort(p.id, p.name, 'output'), { sent: p.sent }));
        handles.access = new StubMidiAccess(handles.inputs, handles.outputs, !!opts.sysex);
        return Promise.resolve(handles.access);
    };

    return handles;
}

export { StubMidiPort };
