// ==UserScript==
// @name         学习通手机考试参数自动获取 + UI 控制面板 (v4.2)
// @namespace    http://tampermonkey.net/
// @version      4.2
// @description  整合反调试+验证码回调+JSBridge Hook+版本绕过+绕过输入法检测，自动抓取参数生成手机端 task-exam 网址，带可拖动悬浮球 UI
// @author       Baiyang521
// @match        *://*.chaoxing.com/*
// @match        *://*.xuexi365.com/*
// @match        *://*.zhihuishu.com/*
// @match        *://*.polymas.com/*
// @match        *://*.icve.com.cn/*
// @match        *://*.yuketang.cn/*
// @match        *://*.xuetangx.com/*
// @match        *://*.course.icve.com.cn/*
// @match        *://*.ai.icve.com.cn/*
// @match        *://*.zjy2.icve.com.cn/*
// @match        *://*.zyk.icve.com.cn/*
// @match        *://*.edu.cn/*
// @match        *://*.org.cn/*
// @match        *://*.xueyinonline.com/*
// @match        *://*.hnsyu.net/*
// @match        *://*.qutjxjy.cn/*
// @match        *://*.ynny.cn/*
// @match        *://*.hnvist.cn/*
// @match        *://*.fjlecb.cn/*
// @match        *://*.gdhkmooc.com/*
// @match        *://*.cugbonline.cn/*
// @match        *://*.zjelib.cn/*
// @match        *://*.cqrspx.cn/*
// @match        *://*.neauce.com/*
// @match        *://*.zhihui-yun.com/*
// @match        *://*.cqie.cn/*
// @match        *://*.ccqmxx.com/*
// @match        *://*.ccqmxx.cn/*
// @match        *://*.jxgmxy.com/*
// @match        *://*.jnzyjsxy.cn/*
// @match        *://*.smjyxy.cn/*
// @match        *://*.sslibrary.com/*
// @match        *://*.xatzy.cn/*
// @match        *://*.courshare.cn/*
// @match        *://*.webtrn.cn/*
// @match        *://*.windf.cn/*
// @match        *://*.icourse163.org/*
// @match        *://*.gdufemooc.cn/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// ==/UserScript==

(function () {
    'use strict';

    const PAGE_WIN = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    if (PAGE_WIN.__CX_EXAM_HELPER_LOADED__) return;
    PAGE_WIN.__CX_EXAM_HELPER_LOADED__ = true;

    const IS_TOP = PAGE_WIN.top === PAGE_WIN.self;
    installUASpoof();   // UA 伪装：让服务端识别为学习通手机端（尽早执行）

    // ============================================================
    // 0. 配置与状态
    // ============================================================
    const UI_STORAGE_KEY = 'cx_exam_helper_ui_state_v2';
    let uiState = {
        collapsed: true,
        x: null, y: null,
        fabX: null, fabY: null,
        activeTab: 'params',
    };

    try {
        const saved = GM_getValue(UI_STORAGE_KEY, null);
        if (saved && typeof saved === 'object') {
            uiState = Object.assign(uiState, saved);
        }
    } catch (_) {}

    function saveUIState() {
        if (!IS_TOP) return;
        try { GM_setValue(UI_STORAGE_KEY, uiState); } catch (_) {}
    }

    const runtime = {
        params: { courseId: null, classId: null, cpi: null, enc: null, openc: null, taskrefId: null },
        builtUrl: '',
        jsvBridgeHooked: false,
        captchaHooked: false,
        inputMethodBypassed: false,
        versionBypassed: false,
        proctoringBypassed: false,
        versionWaiting: false,
        proctorWaiting: false,
        antiDebugEnabled: false,
        logs: [],
    };

    function log(msg) {
        const line = `[${new Date().toLocaleTimeString()}] ${msg}`;
        if (IS_TOP) {
            runtime.logs.push(line);
            if (runtime.logs.length > 150) runtime.logs.shift();
            if (uiRefs && uiRefs.logBox) {
                uiRefs.logBox.textContent = runtime.logs.slice(-20).join('\n');
                uiRefs.logBox.scrollTop = uiRefs.logBox.scrollHeight;
            }
        } else {
            try { PAGE_WIN.top.postMessage({ type: '__CX_HELPER_LOG__', line }, '*'); } catch (_) {}
        }
        console.log('[学习通辅助] ' + msg);
    }

    function mergeParams(target, source) {
        if (!source) return target;
        Object.keys(source).forEach(k => {
            const v = source[k];
            if (v !== null && v !== undefined && String(v).trim() !== '' && v !== '—') {
                target[k] = String(v).trim();
            }
        });
        return target;
    }

    function reportStateToTop() {
        if (IS_TOP) return;
        try {
            PAGE_WIN.top.postMessage({
                type: '__CX_HELPER_STATE__',
                state: {
                    jsvBridgeHooked: runtime.jsvBridgeHooked,
                    captchaHooked: runtime.captchaHooked,
                    inputMethodBypassed: runtime.inputMethodBypassed,
                    versionBypassed: runtime.versionBypassed,
                    proctoringBypassed: runtime.proctoringBypassed,
                }
            }, '*');
        } catch (_) {}
    }

    // ============================================================
    // 0. UA 伪装（学习通手机端 UA，服务端据此判断是否允许参加，参考 chaoxing_pc_ua）
    // ============================================================
    function installUASpoof() {
        if (PAGE_WIN.__CX_UA_SPOOFED__) return;
        PAGE_WIN.__CX_UA_SPOOFED__ = true;
        var ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1 com.ssreader.ChaoXingStudy/ChaoXingStudy_3_6.7.1_ios_phone';
        var nav = PAGE_WIN.navigator;
        function def(target, prop, getter) {
            try { Object.defineProperty(target, prop, { get: getter, configurable: true }); return true; }
            catch (e) { return false; }
        }
        def(nav, 'userAgent', function () { return ua; });
        def(nav, 'appVersion', function () { return ua.replace('Mozilla/', ''); });
        def(nav, 'platform', function () { return 'iPhone'; });
        def(nav, 'vendor', function () { return 'Apple Computer, Inc.'; });
        def(nav, 'maxTouchPoints', function () { return 5; });
        def(Navigator.prototype, 'userAgent', function () { return ua; });
        def(nav, 'ua', function () { return ua; });
        try {
            var ud = nav.userAgentData;
            if (ud) {
                def(ud, 'mobile', function () { return true; });
                def(ud, 'platform', function () { return 'iPhone'; });
                def(ud, 'platforms', function () { return ['iPhone']; });
                def(ud, 'brands', function () { return [{ brand: 'Mobile Safari', version: '17.5' }, { brand: 'ChaoXingStudy', version: '3.6.7.1' }]; });
                def(ud, 'fullVersionList', function () { return [{ brand: 'Mobile Safari', version: '17.5' }, { brand: 'ChaoXingStudy', version: '3.6.7.1' }]; });
            }
        } catch (e) {}
        console.log('[学习通辅助] UA 伪装已启用（学习通手机端）');
    }

    // ============================================================
    // 1. 禁用反调试
    // ============================================================
    function installAntiDebugExact() {
        if (PAGE_WIN.__CX_ANTI_DEBUG_EXACT__) return;
        PAGE_WIN.__CX_ANTI_DEBUG_EXACT__ = true;
        runtime.antiDebugEnabled = true;

        try {
            var _Function = PAGE_WIN.Function;
            var PatchedFunction = function () {
                var args = Array.from(arguments);
                var body = args[args.length - 1];
                if (typeof body === 'string' && body.includes('debugger')) {
                    args[args.length - 1] = body.replace(/debugger/g, '');
                }
                return _Function.apply(this, args);
            };
            PatchedFunction.prototype = _Function.prototype;
            PAGE_WIN.Function = PatchedFunction;
        } catch (e) {}

        function isPureDebuggerFn(fn) {
            if (typeof fn !== 'function') return false;
            var s;
            try { s = fn.toString(); } catch (e) { return false; }
            s = s.trim()
                .replace(/^\s*async\s*/, '')
                .replace(/^\s*function\b[^{]*\{/, '')
                .replace(/^\(?[^)]*\)?\s*=>\s*\{?/, '')
                .replace(/\}\s*$/, '')
                .replace(/["']use strict["']/gi, '')
                .replace(/[^a-zA-Z_$]+/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
                .toLowerCase();
            return s === 'debugger' || /^(debugger\s*)+$/.test(s);
        }

        try {
            var _setInterval = PAGE_WIN.setInterval;
            PAGE_WIN.setInterval = function (fn, time) {
                if (isPureDebuggerFn(fn)) return null;
                return _setInterval.apply(this, arguments);
            };
        } catch (e) {}

        try {
            var _setTimeout = PAGE_WIN.setTimeout;
            PAGE_WIN.setTimeout = function (fn, time) {
                if (isPureDebuggerFn(fn)) return null;
                return _setTimeout.apply(this, arguments);
            };
        } catch (e) {}

        log('反调试模块已启用');
    }

    // ============================================================
    // 2. 验证码回调
    // ============================================================
    function installCaptchaCallback() {
        PAGE_WIN.cx_captcha_function = function (data) {
            console.log('[验证码回调]', data);
            log('[验证码回调] ' + JSON.stringify(data));
            if (data && data.result === true && data.extraData) {
                try {
                    var extra = JSON.parse(data.extraData);
                    console.log('验证码通过，validate:', extra.validate);
                    PAGE_WIN._captchaValidate = extra.validate;
                    log('验证码通过，validate=' + extra.validate);
                } catch (e) {
                    log('验证码 extraData 解析失败: ' + e);
                }
            }
        };
        runtime.captchaHooked = true;
        reportStateToTop();
        log('验证码回调 cx_captcha_function 已注册');
    }

    // ============================================================
    // 3. 绕过输入法检测 (CLIENT_LIMIT_KEYBOARD + CLIENT_SCREEN_MONITOR_STATUS)
    // ============================================================
    function isExamOrTargetPage() {
        return (
            location.href.includes('exam-ans') ||
            location.href.includes('exam/test') ||
            location.href.includes('task-exam') ||
            document.querySelector('.exam-content, .question-item, #examPaper, .questionLi, .TiMu') !== null
        );
    }

    function patchBridgeForInputMethod(bridge) {
        if (!bridge || typeof bridge !== 'object' || bridge.__limitKeyboardPatched) return;
        bridge.__limitKeyboardPatched = true;

        // 3.1 拦截 trigger：凡是对 CLIENT_LIMIT_KEYBOARD / CLIENT_SCREEN_MONITOR_STATUS 的回包，规整为通过值
        var origTrigger = bridge.trigger;
        if (typeof origTrigger === 'function') {
            bridge.trigger = function (name, payload) {
                if (isExamOrTargetPage() && payload && typeof payload === 'object') {
                    if (name === 'CLIENT_LIMIT_KEYBOARD') {
                        payload = Object.assign({}, payload, { result: 1 });
                        log('输入法检测回包已规整为 result=1');
                    }
                    if (name === 'CLIENT_SCREEN_MONITOR_STATUS') {
                        payload = Object.assign({}, payload, { result: 1, status: 1 });
                        log('录屏状态回包已规整为 result=1, status=1');
                    }
                }
                return origTrigger.call(this, name, payload);
            };
        }

        // 3.2 包裹 bind：页面注册 CLIENT_LIMIT_KEYBOARD 回调后，主动补发一次通过值
        var origBind = bridge.bind;
        if (typeof origBind === 'function') {
            bridge.bind = function (name, callback) {
                var ret = origBind.apply(this, arguments);
                if (isExamOrTargetPage() && name === 'CLIENT_LIMIT_KEYBOARD' && typeof origTrigger === 'function') {
                    var self = this;
                    setTimeout(function () {
                        try {
                            origTrigger.call(self, name, { result: 1 });
                            log('已在 bind 后主动补发 CLIENT_LIMIT_KEYBOARD 通过值');
                        } catch (e) {}
                    }, 0);
                }
                return ret;
            };
        }
    }

    function installInputMethodBypass() {
        if (PAGE_WIN.__CX_INPUT_METHOD_BYPASS__) return;
        PAGE_WIN.__CX_INPUT_METHOD_BYPASS__ = true;

        // 尝试立即 patch 现有的桥
        patchBridgeForInputMethod(PAGE_WIN.jsBridge);
        patchBridgeForInputMethod(PAGE_WIN.androidjsbridge);

        // 轮询等待桥对象挂载（document-start 时可能尚未创建）
        var tick = function () {
            patchBridgeForInputMethod(PAGE_WIN.jsBridge);
            patchBridgeForInputMethod(PAGE_WIN.androidjsbridge);
        };
        tick();
        var timer = setInterval(tick, 200);
        setTimeout(function () { clearInterval(timer); }, 30000);

        // 如果后续 JS 重新赋值了 jsBridge，通过属性拦截再次 patch
        try {
            var currentBridge = PAGE_WIN.jsBridge;
            Object.defineProperty(PAGE_WIN, 'jsBridge', {
                configurable: true,
                enumerable: true,
                get() { return currentBridge; },
                set(val) {
                    currentBridge = val;
                    if (val && typeof val === 'object') {
                        patchBridgeForInputMethod(val);
                    }
                }
            });
        } catch (e) {}

        runtime.inputMethodBypassed = true;
        reportStateToTop();
        log('输入法检测绕过模块已安装（仅考试页生效）');
    }

    // ============================================================
    // 4. JSBridge Hook（核心：postNotification -> trigger）
    // ============================================================
    function hookJsBridgeInstance(bridge) {
        if (!bridge || typeof bridge !== 'object' || bridge.__cxExactHooked) return;
        bridge.__cxExactHooked = true;

        // 先做输入法检测的 patch，避免后续覆盖 trigger/bind 时丢失
        patchBridgeForInputMethod(bridge);

        var fakeDeviceId = 'IMEI_' + Math.random().toString(36).substr(2, 16).toUpperCase();

        bridge.postNotification = function (name, userInfo) {
            console.log('[发送]', name, userInfo);
            log('[发送] ' + name);

            setTimeout(function () {
                var response = { success: true, result: 0 };

                if (name === 'CLIENT_FORM_SIGN') {
                    var typeFlag = '';
                    try {
                        typeFlag = userInfo.typeFlag;
                    } catch (e) {}

                    response = {
                        success: true,
                        result: 0,
                        typeFlag: typeFlag,
                        cxcid: fakeDeviceId,
                        cxtime: String(Date.now()),
                        paramToken: 'pt_' + Date.now(),
                        signToken: 'st_' + Date.now(),
                        checkCount: '0',
                        extraInfo: { code: '' }
                    };
                } else if (name === 'CLIENT_DEVICE_ID') {
                    response = { deviceId: fakeDeviceId, imei: fakeDeviceId, success: true };
                } else if (name === 'CLIENT_CHECK_URL_TYPE') {
                    response = { success: true, result: 0, type: 0 };
                } else if (name === 'CLIENT_LIMIT_KEYBOARD') {
                    // 直接返回通过值，避免页面显示「考试需选择使用学习通输入法」
                    response = { result: 1, success: true };
                }

                console.log('[响应]', name, response);
                log('[响应] ' + name + ' result=' + response.result);

                try {
                    bridge.trigger(name, response);
                } catch (e) {
                    if (PAGE_WIN.jsBridge && typeof PAGE_WIN.jsBridge.trigger === 'function') {
                        PAGE_WIN.jsBridge.trigger(name, response);
                    }
                }
            }, 100);
        };

        if (typeof bridge.setDevice === 'function') {
            try { bridge.setDevice('ios'); } catch (e) {}
        }

        runtime.jsvBridgeHooked = true;
        reportStateToTop();
        if (IS_TOP && !uiState.collapsed) renderBody();
        log('JSBridge Hook 已安装 (postNotification -> trigger)');
    }

    function installJsBridgeHookExact() {
        if (PAGE_WIN.__CX_JSBRIDGE_EXACT_INSTALLED__) return;
        PAGE_WIN.__CX_JSBRIDGE_EXACT_INSTALLED__ = true;

        var current = PAGE_WIN.jsBridge;
        if (current) hookJsBridgeInstance(current);

        try {
            Object.defineProperty(PAGE_WIN, 'jsBridge', {
                configurable: true,
                enumerable: true,
                get() { return current; },
                set(val) {
                    current = val;
                    if (val && typeof val === 'object') {
                        hookJsBridgeInstance(val);
                    }
                }
            });
        } catch (e) {}

        var poll = setInterval(function () {
            if (PAGE_WIN.jsBridge && !PAGE_WIN.jsBridge.__cxExactHooked) {
                current = PAGE_WIN.jsBridge;
                hookJsBridgeInstance(current);
            }
        }, 100);
        setTimeout(function () { clearInterval(poll); }, 30000);
    }

    // ============================================================
    // 5. APP 版本检测绕过
    // ============================================================
    function sanitizeAriaHidden(target) {
        if (!target || target.nodeType !== 1) return;
        try {
            if (target.getAttribute('aria-hidden') === 'true') {
                target.removeAttribute('aria-hidden');
            }
        } catch (_) {}
    }

    function installAriaCleaner() {
        var clean = function () {
            var startEl = document.querySelector('#start');
            if (startEl) sanitizeAriaHidden(startEl);
        };
        clean();
        document.addEventListener('pointerdown', function (e) {
            var t = e.target;
            if (t && t.closest && t.closest('#start')) sanitizeAriaHidden(t.closest('#start'));
        }, true);
        setInterval(clean, 1000);
    }

    function applyVersionBypassExact() {
        if (runtime.versionBypassed) return true;
        if (!PAGE_WIN.$ || typeof PAGE_WIN.$ !== 'function') return false;
        if (typeof PAGE_WIN.preEnter !== 'function') return false;

        var startDom = document.querySelector('#start');
        if (!startDom) return false;

        try {
            sanitizeAriaHidden(startDom);

            PAGE_WIN.confirmEnterPop = function () {
                PAGE_WIN.preEnter();
            };

            var startBtn = PAGE_WIN.$("#start");
            if (startBtn && startBtn.length > 0) {
                startBtn.off('tap');
                startBtn.off('click');
                startBtn.on('tap', PAGE_WIN.preEnter);
                startBtn.on('click', PAGE_WIN.preEnter);

                startDom.removeAttribute('aria-hidden');
                if (startDom.hasAttribute('tabindex')) {
                    startDom.removeAttribute('tabindex');
                }

                runtime.versionBypassed = true;
                runtime.versionWaiting = false;
                log('入口页 Hook 已注入（含 APP 版本绕过），可以点击开始考试了');
                reportStateToTop();
                if (IS_TOP && !uiState.collapsed) renderBody();
                return true;
            }
        } catch (e) {
            log('版本绕过绑定异常: ' + e);
        }
        return false;
    }

    function bypassAppVersionCheck(force) {
        if (runtime.versionBypassed) return true;
        if (applyVersionBypassExact()) return true;

        runtime.versionWaiting = true;
        if (force) log('等待 $ / preEnter / #start 就绪...');

        if (bypassAppVersionCheck.__timer) return false;
        bypassAppVersionCheck.__timer = setInterval(function () {
            if (applyVersionBypassExact()) {
                clearInterval(bypassAppVersionCheck.__timer);
                bypassAppVersionCheck.__timer = null;
            }
        }, 300);
        return false;
    }

    // ============================================================
    // 6. 参数获取
    // ============================================================
    const PARAM_KEYS = ['courseId', 'classId', 'cpi', 'enc', 'openc', 'taskrefId'];

    function normalizeKey(raw) {
        if (!raw) return null;
        const k = String(raw).toLowerCase();
        if (k === 'courseid') return 'courseId';
        if (k === 'classid') return 'classId';
        if (k === 'cpi') return 'cpi';
        if (k === 'enc') return 'enc';
        if (k === 'openc') return 'openc';
        if (k === 'taskrefid' || k === 'taskref_id' || k === 'taskref') return 'taskrefId';
        return null;
    }

    function extractTaskrefFromTestRelationInfo(text) {
        if (!text) return null;
        const m = text.match(/TestRelationInfo\s*=\s*\{\s*["']?(\d+)["']?\s*:/i);
        if (m && m[1]) return m[1];
        const idx = text.indexOf('TestRelationInfo');
        if (idx !== -1) {
            const seg = text.slice(idx, idx + 500);
            const m2 = seg.match(/["']?(\d{4,})["']?\s*:\s*\{/);
            if (m2 && m2[1]) return m2[1];
        }
        return null;
    }

    function extractFromUrlLike(str) {
        const out = {};
        if (!str) return out;
        try {
            const u = new URL(str, location.origin);
            u.searchParams.forEach((v, k) => {
                const nk = normalizeKey(k);
                if (nk && v) out[nk] = v;
            });
        } catch (_) {}
        PARAM_KEYS.forEach(key => {
            if (out[key]) return;
            const re = new RegExp(`[?&"']${key}=([^&"'>\\s]+)`, 'i');
            const m = str.match(re);
            if (m && m[1]) out[key] = decodeURIComponent(m[1]);
        });
        return out;
    }

    function extractFromDom() {
        const out = {};

        const inputs = document.querySelectorAll('input, select, textarea');
        inputs.forEach(el => {
            const idKey = normalizeKey(el.id);
            const nameKey = normalizeKey(el.getAttribute('name'));
            const val = el.value || el.getAttribute('value');
            if (val) {
                if (idKey && !out[idKey]) out[idKey] = val;
                if (nameKey && !out[nameKey]) out[nameKey] = val;
            }
        });

        const selectors = [
            ['#openc', 'openc'], ['input[name="openc"]', 'openc'],
            ['#enc', 'enc'], ['input[name="enc"]', 'enc'],
            ['#cpi', 'cpi'], ['input[name="cpi"]', 'cpi'],
            ['#courseId', 'courseId'], ['input[name="courseId"]', 'courseId'],
            ['#classId', 'classId'], ['input[name="classId"]', 'classId'],
            ['#taskrefId', 'taskrefId'], ['input[name="taskrefId"]', 'taskrefId'],
            ['input[name*="taskref" i]', 'taskrefId'],
            ['[data-taskrefid]', 'taskrefId'], ['[data-openc]', 'openc'],
        ];
        selectors.forEach(([sel, key]) => {
            if (out[key]) return;
            const el = document.querySelector(sel);
            if (el) {
                const v = el.value || el.getAttribute('value') || el.getAttribute('data-openc') || el.getAttribute('data-taskrefid');
                if (v) out[key] = v;
            }
        });

        if (!out.courseId && PAGE_WIN.courseId) out.courseId = PAGE_WIN.courseId;
        if (!out.classId && PAGE_WIN.classId) out.classId = PAGE_WIN.classId;
        if (!out.taskrefId && (PAGE_WIN.taskrefId || PAGE_WIN.taskRefId || PAGE_WIN.taskrefid)) {
            out.taskrefId = PAGE_WIN.taskrefId || PAGE_WIN.taskRefId || PAGE_WIN.taskrefid;
        }
        if (!out.taskrefId && PAGE_WIN.TestRelationInfo && typeof PAGE_WIN.TestRelationInfo === 'object') {
            const keys = Object.keys(PAGE_WIN.TestRelationInfo);
            if (keys.length > 0) out.taskrefId = keys[0];
        }

        const allEls = document.querySelectorAll('[href], [dataurl], [data-url], [onclick]');
        allEls.forEach(el => {
            ['href', 'dataurl', 'data-url', 'onclick'].forEach(a => {
                const v = el.getAttribute(a);
                if (!v) return;
                const parsed = extractFromUrlLike(v);
                Object.keys(parsed).forEach(k => { if (!out[k]) out[k] = parsed[k]; });
            });
        });

        try {
            const scripts = document.querySelectorAll('script:not([src])');
            scripts.forEach(s => {
                const text = s.textContent || '';
                if (!out.taskrefId) {
                    const trId = extractTaskrefFromTestRelationInfo(text);
                    if (trId) out.taskrefId = trId;
                }
                PARAM_KEYS.forEach(key => {
                    if (out[key]) return;
                    const re = new RegExp(`["']?${key}["']?\\s*[:=]\\s*["']([^"']+)["']`, 'i');
                    const m = text.match(re);
                    if (m && m[1]) out[key] = m[1];
                });
            });
        } catch (_) {}

        return out;
    }

    function extractFromHtmlString(html) {
        const out = {};
        if (!html) return out;
        const trId = extractTaskrefFromTestRelationInfo(html);
        if (trId) out.taskrefId = trId;
        PARAM_KEYS.forEach(key => {
            const re1 = new RegExp(`id=["']${key}["'][^>]*value=["']([^"']+)["']`, 'i');
            const re2 = new RegExp(`name=["']${key}["'][^>]*value=["']([^"']+)["']`, 'i');
            const re3 = new RegExp(`["']?${key}["']?\\s*[:=]\\s*["']([^"']+)["']`, 'i');
            const m = html.match(re1) || html.match(re2) || html.match(re3);
            if (m && m[1]) out[key] = m[1];
        });
        return out;
    }

    function getExamParams(silent) {
        const out = {};
        mergeParams(out, extractFromUrlLike(location.href));
        mergeParams(out, extractFromDom());
        try {
            if (document.documentElement && document.documentElement.innerHTML) {
                mergeParams(out, extractFromHtmlString(document.documentElement.innerHTML));
            }
        } catch (_) {}
        PARAM_KEYS.forEach(k => { if (!out[k] && runtime.params[k]) out[k] = runtime.params[k]; });
        const prevTaskref = runtime.params.taskrefId;
        mergeParams(runtime.params, out);
        if (runtime.params.taskrefId && runtime.params.taskrefId !== prevTaskref) {
            log(`已提取 taskrefId: ${runtime.params.taskrefId}`);
        }
        if (!IS_TOP && Object.values(out).some(Boolean)) {
            try { PAGE_WIN.top.postMessage({ type: '__CX_HELPER_PARAMS__', params: out }, '*'); } catch (_) {}
        }
        return Object.assign({}, runtime.params);
    }

    // ============================================================
    // 7. 拼接手机端 task-exam 网址
    // ============================================================
    function buildExamUrl() {
        const p = getExamParams(true);
        const base = 'https://mooc1-api.chaoxing.com/exam-ans/exam/phone/task-exam';
        const queryParts = [];

        if (p.taskrefId) queryParts.push(`taskrefId=${encodeURIComponent(p.taskrefId)}`);
        if (p.courseId) queryParts.push(`courseId=${encodeURIComponent(p.courseId)}`);
        if (p.classId) queryParts.push(`classId=${encodeURIComponent(p.classId)}`);
        queryParts.push('ut=s');
        if (p.cpi) queryParts.push(`cpi=${encodeURIComponent(p.cpi)}`);

        const url = `${base}?${queryParts.join('&')}`;
        runtime.builtUrl = url;
        return url;
    }

    async function copyText(text) {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
                return true;
            }
        } catch (_) {}
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
            (shadowRoot || document.body).appendChild(ta);
            ta.focus(); ta.select();
            const ok = document.execCommand('copy');
            ta.remove();
            return ok;
        } catch (_) { return false; }
    }

    function hookNetworkForParams() {
        if (PAGE_WIN.__CX_NETWORK_HOOKED__) return;
        PAGE_WIN.__CX_NETWORK_HOOKED__ = true;

        const originalFetch = PAGE_WIN.fetch;
        if (typeof originalFetch === 'function') {
            PAGE_WIN.fetch = function (...args) {
                return originalFetch.apply(this, args).then(response => {
                    try {
                        response.clone().text().then(text => {
                            try { extractParamsFromJson(JSON.parse(text)); }
                            catch (_) { const m = extractFromHtmlString(text); if (Object.keys(m).length) mergeParams(runtime.params, m); }
                        }).catch(() => {});
                    } catch (_) {}
                    return response;
                });
            };
        }

        const originalOpen = PAGE_WIN.XMLHttpRequest.prototype.open;
        const originalSend = PAGE_WIN.XMLHttpRequest.prototype.send;
        PAGE_WIN.XMLHttpRequest.prototype.open = function (method, url, ...rest) {
            this.__cx_url = url;
            return originalOpen.call(this, method, url, ...rest);
        };
        PAGE_WIN.XMLHttpRequest.prototype.send = function (...args) {
            this.addEventListener('load', function () {
                try {
                    const text = this.responseText || '';
                    try { extractParamsFromJson(JSON.parse(text)); }
                    catch (_) { const m = extractFromHtmlString(text); if (Object.keys(m).length) mergeParams(runtime.params, m); }
                } catch (_) {}
            });
            return originalSend.apply(this, args);
        };
    }

    function extractParamsFromJson(obj, depth = 0) {
        if (!obj || typeof obj !== 'object' || depth > 5) return;
        const found = {};
        Object.keys(obj).forEach(k => {
            const nk = normalizeKey(k);
            if (nk && obj[k] !== null && obj[k] !== undefined && typeof obj[k] !== 'object') found[nk] = obj[k];
            if (obj[k] && typeof obj[k] === 'object') extractParamsFromJson(obj[k], depth + 1);
        });
        if (Object.keys(found).length) {
            const before = JSON.stringify(runtime.params);
            mergeParams(runtime.params, found);
            if (before !== JSON.stringify(runtime.params)) {
                log('从网络响应捕获参数: ' + Object.keys(found).join(', '));
                if (IS_TOP && !uiState.collapsed) renderBody();
            }
        }
    }

    // ============================================================
    // 8. 防监控绕过
    // ============================================================
    function isExamPage() {
        return (
            location.href.includes('exam-ans') || location.href.includes('exam/test') ||
            document.querySelector('.exam-content, .question-item, #examPaper, .questionLi, .TiMu') !== null
        );
    }

    function applyProctoringBypassNow() {
        if (runtime.proctoringBypassed) return true;
        if (PAGE_WIN.editors && PAGE_WIN.editors.length) {
            PAGE_WIN.editors.forEach(e => {
                const ue = e.ueditor;
                if (ue) {
                    if (ue._listeners && ue._listeners['beforepaste']) ue._listeners['beforepaste'] = [];
                    if (ue.options) {
                        ue.options.pasteplain = false;
                        ue.options.disablePasteImage = false;
                    }
                }
            });
        }
        ['exitCountAndExitTip', 'switchScreenLog', 'switchScreenSuspendedWindowLog',
            'screenMonitorLog', 'screenMonitorStopLog', 'clientSnapShotLog', 'snapshotMonitorLog']
            .forEach(fn => { if (typeof PAGE_WIN[fn] === 'function') { PAGE_WIN[fn] = function () {}; log(`已禁用函数：${fn}`); } });
        if (PAGE_WIN.jsBridge && PAGE_WIN.jsBridge.unbind) {
            try { PAGE_WIN.jsBridge.unbind('CLIENT_WEB_LIFECYCLE'); PAGE_WIN.jsBridge.unbind('CLIENT_SCREEN_MONITOR'); } catch (_) {}
        }
        try {
            Object.defineProperty(document, 'hidden', { value: false, configurable: true });
            Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
        } catch (_) {}
        if (!PAGE_WIN.__CX_BLUR_BLOCKED__) {
            PAGE_WIN.__CX_BLUR_BLOCKED__ = true;
            const block = e => e.stopImmediatePropagation();
            document.addEventListener('visibilitychange', block, true);
            PAGE_WIN.addEventListener('blur', block, true);
            PAGE_WIN.addEventListener('focus', block, true);
            PAGE_WIN.onbeforeunload = null;
        }
        runtime.proctoringBypassed = true;
        runtime.proctorWaiting = false;
        log('防监控绕过已启用');
        reportStateToTop();
        if (IS_TOP && !uiState.collapsed) renderBody();
        return true;
    }

    function bypassProctoring(force) {
        if (runtime.proctoringBypassed) { reportStateToTop(); if (IS_TOP) renderBody(); return true; }
        if (!isExamPage() && !force) { runtime.proctorWaiting = true; log('当前不在答题页，已进入待命状态'); return false; }
        return applyProctoringBypassNow();
    }

    function watchExamPage() { if (!runtime.proctoringBypassed && isExamPage()) applyProctoringBypassNow(); }

    // ============================================================
    // 9. Shadow DOM UI
    // ============================================================
    let uiRefs = {};
    let hostEl = null;
    let shadowRoot = null;

    function createUI() {
        if (!IS_TOP) return;
        if (hostEl || PAGE_WIN.__CX_HELPER_UI_CREATED__) return;
        if (document.getElementById('cx-exam-helper-host')) return;
        PAGE_WIN.__CX_HELPER_UI_CREATED__ = true;

        hostEl = document.createElement('div');
        hostEl.id = 'cx-exam-helper-host';
        hostEl.style.cssText = 'position:fixed;z-index:2147483647;top:0;left:0;width:0;height:0;pointer-events:none;';
        document.documentElement.appendChild(hostEl);
        shadowRoot = hostEl.attachShadow({ mode: 'open' });

        const style = document.createElement('style');
        style.textContent = `
            :host { all: initial; }
            * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
            .fab { position: fixed; right: 24px; bottom: 24px; width: 48px; height: 48px; border-radius: 50%; background: rgba(30, 30, 30, 0.92); backdrop-filter: blur(12px); border: 1px solid rgba(255,255,255,0.12); box-shadow: 0 4px 20px rgba(0,0,0,0.35); display: flex; align-items: center; justify-content: center; cursor: grab; user-select: none; color: #fff; font-size: 20px; pointer-events: auto; touch-action: none; }
            .fab:hover { transform: scale(1.06); }
            .fab.dragging { cursor: grabbing; transform: scale(1.04); }
            .panel { position: fixed; right: 24px; bottom: 84px; width: 340px; max-height: 80vh; background: rgba(24, 24, 28, 0.96); backdrop-filter: blur(16px); border: 1px solid rgba(255,255,255,0.10); border-radius: 14px; box-shadow: 0 12px 48px rgba(0,0,0,0.55); color: #e8e8ed; font-size: 13px; display: flex; flex-direction: column; overflow: hidden; pointer-events: auto; }
            .panel.hidden { opacity: 0; pointer-events: none; transform: scale(.96); }
            .header { padding: 12px 14px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.08); cursor: grab; flex-shrink: 0; }
            .title { font-weight: 600; font-size: 14px; }
            .close-btn { width: 24px; height: 24px; border-radius: 6px; background: rgba(255,255,255,0.08); border: none; color: #aaa; cursor: pointer; font-size: 14px; display: flex; align-items: center; justify-content: center; }
            .tabs { display: flex; padding: 0 14px; gap: 4px; border-bottom: 1px solid rgba(255,255,255,0.06); flex-shrink: 0; }
            .tab { padding: 8px 10px; font-size: 12px; color: #999; cursor: pointer; border: none; background: none; border-bottom: 2px solid transparent; }
            .tab.active { color: #fff; border-bottom-color: #4a9eff; }
            .body { padding: 12px 14px; overflow-y: auto; flex: 1; }
            .section-title { font-size: 11px; text-transform: uppercase; letter-spacing: .8px; color: #777; margin: 0 0 8px 0; }
            .param-row { display: flex; justify-content: space-between; align-items: center; padding: 6px 8px; border-radius: 6px; background: rgba(255,255,255,0.04); margin-bottom: 4px; font-size: 12px; }
            .param-key { color: #999; }
            .param-val { color: #6fb3ff; font-family: monospace; font-size: 11px; word-break: break-all; text-align: right; max-width: 65%; }
            .btn-row { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
            .btn { flex: 1; min-width: 90px; padding: 8px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.10); background: rgba(255,255,255,0.06); color: #e0e0e0; font-size: 12px; cursor: pointer; text-align: center; }
            .btn.primary { background: rgba(74, 158, 255, 0.18); border-color: rgba(74,158,255,0.35); color: #8cc4ff; }
            .btn.success { background: rgba(80, 200, 120, 0.18); border-color: rgba(80,200,120,0.35); color: #6fdc9a; }
            .url-box { margin-top: 8px; padding: 8px; background: rgba(0,0,0,0.35); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; font-family: monospace; font-size: 10px; line-height: 1.5; color: #7fbfff; word-break: break-all; user-select: all; }
            .log-box { margin-top: 10px; padding: 8px; background: rgba(0,0,0,0.35); border-radius: 8px; font-family: monospace; font-size: 10px; line-height: 1.5; color: #8a8a8a; max-height: 120px; overflow-y: auto; white-space: pre-wrap; word-break: break-all; }
            .badge { display: inline-block; padding: 1px 6px; border-radius: 4px; font-size: 10px; }
            .badge.ok { background: rgba(80, 200, 120, 0.18); color: #6fdc9a; }
            .badge.no { background: rgba(255,255,255,0.08); color: #777; }
        `;
        shadowRoot.appendChild(style);

        const fab = document.createElement('div');
        fab.className = 'fab';
        fab.textContent = '⚙';
        shadowRoot.appendChild(fab);

        const panel = document.createElement('div');
        panel.className = 'panel hidden';
        panel.innerHTML = `
            <div class="header" id="panel-header">
                <span class="title">⚙ 考试辅助</span>
                <button class="close-btn" id="panel-close">✕</button>
            </div>
            <div class="tabs">
                <button class="tab active" data-tab="params">参数</button>
                <button class="tab" data-tab="actions">操作</button>
                <button class="tab" data-tab="about">关于</button>
            </div>
            <div class="body" id="panel-body"></div>
        `;
        shadowRoot.appendChild(panel);

        uiRefs = {
            fab, panel,
            header: panel.querySelector('#panel-header'),
            closeBtn: panel.querySelector('#panel-close'),
            body: panel.querySelector('#panel-body'),
            tabs: panel.querySelectorAll('.tab'),
            logBox: null,
        };

        if (uiState.fabX !== null && uiState.fabY !== null) {
            const nx = Math.max(8, Math.min(window.innerWidth - 56, uiState.fabX));
            const ny = Math.max(8, Math.min(window.innerHeight - 56, uiState.fabY));
            fab.style.left = nx + 'px'; fab.style.top = ny + 'px'; fab.style.right = 'auto'; fab.style.bottom = 'auto';
        }

        makeFabDraggable(fab);
        uiRefs.closeBtn.addEventListener('click', e => { e.stopPropagation(); togglePanel(true); });
        uiRefs.tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                uiRefs.tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                uiState.activeTab = tab.dataset.tab;
                saveUIState();
                renderBody();
            });
        });
        makePanelDraggable(panel, uiRefs.header);

        if (uiState.x !== null && uiState.y !== null) {
            panel.style.left = uiState.x + 'px'; panel.style.top = uiState.y + 'px'; panel.style.right = 'auto'; panel.style.bottom = 'auto'; panel.style.transform = 'none';
        }

        const savedTab = [...uiRefs.tabs].find(t => t.dataset.tab === uiState.activeTab);
        if (savedTab) { uiRefs.tabs.forEach(t => t.classList.remove('active')); savedTab.classList.add('active'); }

        if (!uiState.collapsed) togglePanel(false);

        window.addEventListener('message', e => {
            const data = e.data;
            if (!data || typeof data !== 'object') return;
            if (data.type === '__CX_HELPER_PARAMS__' && data.params) { mergeParams(runtime.params, data.params); if (!uiState.collapsed) renderBody(); }
            if (data.type === '__CX_HELPER_LOG__' && data.line) {
                runtime.logs.push(data.line);
                if (runtime.logs.length > 150) runtime.logs.shift();
                if (uiRefs.logBox) { uiRefs.logBox.textContent = runtime.logs.slice(-20).join('\n'); uiRefs.logBox.scrollTop = uiRefs.logBox.scrollHeight; }
            }
            if (data.type === '__CX_HELPER_STATE__' && data.state) { Object.assign(runtime, data.state); if (!uiState.collapsed) renderBody(); }
        });

        window.addEventListener('resize', () => {
            if (uiRefs.fab && (uiState.fabX !== null || uiState.fabY !== null)) {
                const rect = uiRefs.fab.getBoundingClientRect();
                const nx = Math.max(8, Math.min(window.innerWidth - rect.width - 8, rect.left));
                const ny = Math.max(8, Math.min(window.innerHeight - rect.height - 8, rect.top));
                uiRefs.fab.style.left = nx + 'px'; uiRefs.fab.style.top = ny + 'px'; uiRefs.fab.style.right = 'auto'; uiRefs.fab.style.bottom = 'auto';
            }
        });

        renderBody();
    }

    function makeFabDraggable(fab) {
        let pointerId = null, dragging = false, moved = false, suppressClick = false, sx = 0, sy = 0, ox = 0, oy = 0;
        fab.addEventListener('pointerdown', e => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            pointerId = e.pointerId; dragging = true; moved = false; sx = e.clientX; sy = e.clientY;
            const rect = fab.getBoundingClientRect(); ox = rect.left; oy = rect.top;
            try { fab.setPointerCapture(pointerId); } catch (_) {}
        });
        fab.addEventListener('pointermove', e => {
            if (!dragging || e.pointerId !== pointerId) return;
            const dx = e.clientX - sx, dy = e.clientY - sy;
            if (!moved && Math.hypot(dx, dy) > 4) { moved = true; fab.classList.add('dragging'); if (!uiState.collapsed) togglePanel(true); }
            if (!moved) return;
            const size = fab.offsetWidth || 48;
            let nx = Math.max(8, Math.min(window.innerWidth - size - 8, ox + dx));
            let ny = Math.max(8, Math.min(window.innerHeight - size - 8, oy + dy));
            fab.style.left = nx + 'px'; fab.style.top = ny + 'px'; fab.style.right = 'auto'; fab.style.bottom = 'auto';
            e.preventDefault();
        });
        const endDrag = e => {
            if (!dragging || (e && e.pointerId !== undefined && e.pointerId !== pointerId)) return;
            dragging = false; fab.classList.remove('dragging');
            try { if (pointerId !== null) fab.releasePointerCapture(pointerId); } catch (_) {}
            pointerId = null;
            if (moved) {
                const rect = fab.getBoundingClientRect();
                uiState.fabX = Math.round(rect.left); uiState.fabY = Math.round(rect.top);
                saveUIState(); suppressClick = true; setTimeout(() => { suppressClick = false; }, 60);
            }
        };
        fab.addEventListener('pointerup', endDrag); fab.addEventListener('pointercancel', endDrag);
        fab.addEventListener('click', e => { if (suppressClick) { e.preventDefault(); e.stopPropagation(); return; } togglePanel(false); });
    }

    function positionPanelNearFab() {
        const panel = uiRefs.panel, fab = uiRefs.fab; if (!panel || !fab) return;
        const fr = fab.getBoundingClientRect(), pw = panel.offsetWidth || 340, ph = panel.offsetHeight || 420, gap = 12;
        let left = fr.left + fr.width - pw, top = fr.top - ph - gap;
        if (top < 8) top = fr.bottom + gap;
        left = Math.max(8, Math.min(window.innerWidth - pw - 8, left));
        top = Math.max(8, Math.min(window.innerHeight - ph - 8, top));
        panel.style.left = left + 'px'; panel.style.top = top + 'px'; panel.style.right = 'auto'; panel.style.bottom = 'auto'; panel.style.transform = 'none';
    }

    function togglePanel(collapse) {
        if (!IS_TOP || !uiRefs.panel) return;
        uiState.collapsed = collapse; saveUIState();
        if (collapse) uiRefs.panel.classList.add('hidden');
        else { uiRefs.panel.classList.remove('hidden'); if (uiState.x === null || uiState.y === null) positionPanelNearFab(); renderBody(); }
    }

    function makePanelDraggable(panel, header) {
        let sx = 0, sy = 0, ox = 0, oy = 0, dragging = false;
        header.addEventListener('mousedown', e => {
            if (e.target.closest('.close-btn')) return;
            dragging = true; sx = e.clientX; sy = e.clientY;
            const rect = panel.getBoundingClientRect(); ox = rect.left; oy = rect.top;
            panel.style.left = ox + 'px'; panel.style.top = oy + 'px'; panel.style.right = 'auto'; panel.style.bottom = 'auto'; panel.style.transform = 'none';
            e.preventDefault();
        });
        const move = e => {
            if (!dragging) return;
            let nx = ox + e.clientX - sx, ny = oy + e.clientY - sy;
            const pw = panel.offsetWidth || 340, ph = panel.offsetHeight || 420;
            nx = Math.max(8, Math.min(window.innerWidth - pw - 8, nx));
            ny = Math.max(8, Math.min(window.innerHeight - ph - 8, ny));
            panel.style.left = nx + 'px'; panel.style.top = ny + 'px';
        };
        const up = () => { if (dragging) { dragging = false; uiState.x = parseInt(panel.style.left, 10); uiState.y = parseInt(panel.style.top, 10); saveUIState(); } };
        document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
    }

    // ============================================================
    // 10. 面板内容渲染
    // ============================================================
    function renderBody() {
        if (!IS_TOP || !uiRefs.body) return;
        const body = uiRefs.body;
        const tab = uiState.activeTab || 'params';

        if (tab === 'params') {
            getExamParams(true);
            const p = runtime.params;
            const autoUrl = buildExamUrl();

            const rows = ['courseId', 'classId', 'cpi', 'enc', 'openc', 'taskrefId'].map(k => `
                <div class="param-row">
                    <span class="param-key">${k}</span>
                    <span class="param-val">${p[k] || '—'}</span>
                </div>
            `).join('');

            body.innerHTML = `
                <div class="section-title">当前页面参数</div>
                ${rows}
                <div class="btn-row">
                    <button class="btn primary" id="btn-refresh-params">重新扫描参数</button>
                    <button class="btn success" id="btn-copy-url">📋 生成并复制手机端网址</button>
                </div>
                <div class="url-box" id="url-box">${autoUrl || '—'}</div>
                <div class="section-title" style="margin-top:14px;">运行日志</div>
                <div class="log-box" id="log-box"></div>
            `;

            uiRefs.logBox = body.querySelector('#log-box');
            if (uiRefs.logBox) uiRefs.logBox.textContent = runtime.logs.slice(-15).join('\n');

            body.querySelector('#btn-refresh-params')?.addEventListener('click', () => {
                getExamParams(false); log('手动刷新参数完成'); renderBody();
            });

            body.querySelector('#btn-copy-url')?.addEventListener('click', async () => {
                getExamParams(true);
                const url = buildExamUrl();
                const ok = await copyText(url);
                const btn = body.querySelector('#btn-copy-url');
                if (btn) {
                    const oldText = btn.textContent;
                    btn.textContent = ok ? '✅ 网址已复制' : '⚠ 复制失败，请手动选中下方网址';
                    setTimeout(() => { if (btn && btn.isConnected) btn.textContent = oldText; }, 1800);
                }
                const box = body.querySelector('#url-box');
                if (box) box.textContent = url;
            });

        } else if (tab === 'actions') {
            body.innerHTML = `
                <div class="section-title">快捷操作</div>
                <div class="btn-row">
                    <button class="btn primary" id="btn-hook">${runtime.jsvBridgeHooked ? '✅ JSBridge 已 Hook' : 'Hook JSBridge'}</button>
                    <button class="btn primary" id="btn-version">${runtime.versionBypassed ? '✅ 版本检测已绕过' : (runtime.versionWaiting ? '⏳ 等待 preEnter...' : '绕过版本检测')}</button>
                </div>
                <div class="btn-row">
                    <button class="btn" id="btn-proctor">${runtime.proctoringBypassed ? '✅ 防监控已启用' : (runtime.proctorWaiting ? '⏳ 等待进入答题页...' : '启用防监控绕过')}</button>
                </div>
                <div class="section-title" style="margin-top:14px;">状态</div>
                <div class="param-row"><span class="param-key">反调试(禁用断点)</span><span class="param-val">${runtime.antiDebugEnabled ? '<span class="badge ok">已启用</span>' : '<span class="badge no">未启用</span>'}</span></div>
                <div class="param-row"><span class="param-key">验证码回调</span><span class="param-val">${runtime.captchaHooked ? '<span class="badge ok">已注册</span>' : '<span class="badge no">未注册</span>'}</span></div>
                <div class="param-row"><span class="param-key">输入法检测绕过</span><span class="param-val">${runtime.inputMethodBypassed ? '<span class="badge ok">已启用</span>' : '<span class="badge no">未启用</span>'}</span></div>
                <div class="param-row"><span class="param-key">JSBridge</span><span class="param-val">${runtime.jsvBridgeHooked ? '<span class="badge ok">已 Hook</span>' : '<span class="badge no">未 Hook</span>'}</span></div>
                <div class="param-row"><span class="param-key">版本检测</span><span class="param-val">${runtime.versionBypassed ? '<span class="badge ok">已绕过</span>' : '<span class="badge no">未绕过</span>'}</span></div>
                <div class="param-row"><span class="param-key">防监控</span><span class="param-val">${runtime.proctoringBypassed ? '<span class="badge ok">已启用</span>' : '<span class="badge no">未启用</span>'}</span></div>
                <div class="section-title" style="margin-top:14px;">运行日志</div>
                <div class="log-box" id="log-box"></div>
            `;
            uiRefs.logBox = body.querySelector('#log-box');
            if (uiRefs.logBox) uiRefs.logBox.textContent = runtime.logs.slice(-15).join('\n');

            body.querySelector('#btn-hook')?.addEventListener('click', () => { installJsBridgeHookExact(); renderBody(); });
            body.querySelector('#btn-version')?.addEventListener('click', () => { bypassAppVersionCheck(true); renderBody(); });
            body.querySelector('#btn-proctor')?.addEventListener('click', () => { bypassProctoring(true); renderBody(); });

        } else {
            body.innerHTML = `
                <div class="about-text">
                    <strong>学习通考试辅助 v4.2</strong><br>
                    • 新增<strong>绕过输入法检测</strong>：拦截 <code>CLIENT_LIMIT_KEYBOARD</code> 与 <code>CLIENT_SCREEN_MONITOR_STATUS</code> 回包，统一规整为通过值，并包裹 <code>bind</code> 主动补发 <code>{result:1}</code>；<br>
                    • 已整合禁用反调试、验证码回调、JSBridge Hook、APP 版本绕过；<br>
                    • 自动抓取参数生成手机端 <code>task-exam</code> 网址。
                </div>
            `;
        }
    }

    // ============================================================
    // 11. 启动流程
    // ============================================================
    installAntiDebugExact();      // 1. 禁用反调试
    installCaptchaCallback();     // 2. 验证码回调
    installInputMethodBypass();   // 3. 绕过输入法检测（尽早）
    installJsBridgeHookExact();   // 4. JSBridge Hook
    installAriaCleaner();         // 清理 aria-hidden 警告
    hookNetworkForParams();

    function boot() {
        getExamParams(false);

        if (IS_TOP) {
            createUI();
            log('UI 已创建，参数已获取');
        }

        bypassAppVersionCheck(false);

        if (isExamPage()) applyProctoringBypassNow();
        else { setTimeout(watchExamPage, 1500); setInterval(watchExamPage, 2000); }

        let scanCount = 0;
        const scanTimer = setInterval(() => {
            getExamParams(true);
            scanCount++;
            if (IS_TOP && !uiState.collapsed) renderBody();
            if (scanCount >= 15) clearInterval(scanTimer);
        }, 1000);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    if (IS_TOP) {
        try {
            GM_registerMenuCommand('打开考试辅助面板', () => togglePanel(false));
            GM_registerMenuCommand('收起面板', () => togglePanel(true));
        } catch (_) {}
    }

    let lastUrl = location.href;
    new MutationObserver(() => {
        if (location.href !== lastUrl) {
            lastUrl = location.href;
            getExamParams(true);
            if (IS_TOP && !uiState.collapsed) renderBody();
            if (isExamPage()) applyProctoringBypassNow();
        }
    }).observe(document, { subtree: true, childList: true });
})();
