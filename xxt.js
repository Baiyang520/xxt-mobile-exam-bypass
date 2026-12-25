// ==UserScript==
// @name         学习通手机考试参数自动获取 + UI 控制面板 (v4.4)
// @namespace    http://tampermonkey.net/
// @version      4.4
// @description  真实端侧签名（RSA-1024/SHA-256）+ SSO 获取 cid/sc + Android 7.0.6 schild UA，整合反调试+验证码回调+JSBridge Hook+版本绕过+输入法检测绕过
// @author       Baiyang521
// @license      CC BY-NC-SA 4.0; https://creativecommons.org/licenses/by-nc-sa/4.0/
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
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      sso.chaoxing.com
// ==/UserScript==

(function () {
    'use strict';

    const PAGE_WIN = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    if (PAGE_WIN.__CX_EXAM_HELPER_LOADED__) return;
    PAGE_WIN.__CX_EXAM_HELPER_LOADED__ = true;

    const IS_TOP = PAGE_WIN.top === PAGE_WIN.self;
    installUASpoof();   // UA 伪装：让服务端识别为学习通手机端（尽早执行）
    injectPageContextHelper();   // 页面主世界 Helper：兼容 const/let 词法绑定并持续接管入口页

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
        bridge: null,
        androidBridge: null,
        jsvBridgeHooked: false,
        captchaHooked: false,
        inputMethodBypassed: false,
        versionBypassed: false,
        proctoringBypassed: false,
        versionWaiting: false,
        proctorWaiting: false,
        versionHookInstalled: false,
        pageHooksInstalled: false,
        pageHookTimer: null,
        confirmWrapper: null,
        confirmOriginal: null,
        jqStartHandler: null,
        captchaWrapper: null,
        captchaOriginal: null,
        captchaValidate: '',
        lastStartInvokeAt: 0,
        lastBridgeErrorLogAt: 0,
        lastUrl: location.href,
        antiDebugEnabled: false,
        spoofUa: PAGE_WIN.__CX_SPOOF_UA__ || '',
        deviceId: PAGE_WIN.__CX_DEVICE_UNIQUE_ID__ || null,
        clientId: null,
        cxcid: null,
        sc: null,
        credsT: null,
        credsReady: false,
        credsFetching: false,
        credsPromise: null,
        credsError: null,
        credsGeneration: 0,
        ssoFetchedAt: 0,
        credsRetryAfter: 0,
        lastParamToken: '',
        lastSignToken: '',
        lastSignAt: 0,
        lastSignError: '',
        signCount: 0,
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
                    credsReady: runtime.credsReady,
                    credsFetching: runtime.credsFetching,
                    credsError: runtime.credsError,
                    cxcid: runtime.cxcid,
                    sc: runtime.sc,
                    ssoFetchedAt: runtime.ssoFetchedAt,
                    signCount: runtime.signCount,
                    lastSignAt: runtime.lastSignAt,
                    lastSignError: runtime.lastSignError,
                    lastParamToken: runtime.lastParamToken,
                    lastSignToken: runtime.lastSignToken,
                }
            }, '*');
        } catch (_) {}
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
        });
    }

    const PAGE_IDENTIFIER_RE = /^[A-Za-z_$][\w$]*$/;

    function getPageHelper() {
        try {
            const helper = PAGE_WIN.__CX_PAGE_HELPER__;
            if (helper && typeof helper === 'object') return helper;
        } catch (_) {}
        return null;
    }

    function pageContextHelper() {
        var w = window;
        if (w.__CX_PAGE_HELPER_INSTALLED__ && w.__CX_PAGE_HELPER__ && typeof w.__CX_PAGE_HELPER__.sync === 'function') {
            try { w.__CX_PAGE_HELPER__.sync(); } catch (_) {}
            return;
        }
        w.__CX_PAGE_HELPER_INSTALLED__ = true;

        var lastStartHandledAt = 0;
        var lastTouch = null;
        var jqHandler = null;
        var confirmWrapper = null;
        var lastPrevHandledAt = 0;
        var navPointerStyleAdded = false;
        var pendingNavToken = 0;

        function read(name) {
            try {
                if (name === 'preEnter') return typeof preEnter !== 'undefined' ? preEnter : undefined;
                if (name === 'confirmEnterPop') return typeof confirmEnterPop !== 'undefined' ? confirmEnterPop : undefined;
                if (name === 'jsBridge') return typeof jsBridge !== 'undefined' ? jsBridge : undefined;
                if (name === 'androidjsbridge') return typeof androidjsbridge !== 'undefined' ? androidjsbridge : undefined;
                if (name === '$') return typeof $ !== 'undefined' ? $ : undefined;
                if (name === 'jQuery') return typeof jQuery !== 'undefined' ? jQuery : undefined;
                if (name === 'editors') return typeof editors !== 'undefined' ? editors : undefined;
                if (name === 'TestRelationInfo') return typeof TestRelationInfo !== 'undefined' ? TestRelationInfo : undefined;
                if (name === 'courseId') return typeof courseId !== 'undefined' ? courseId : undefined;
                if (name === 'classId') return typeof classId !== 'undefined' ? classId : undefined;
                if (name === 'taskrefId') return typeof taskrefId !== 'undefined' ? taskrefId : undefined;
                if (name === 'taskRefId') return typeof taskRefId !== 'undefined' ? taskRefId : undefined;
                if (name === 'taskrefid') return typeof taskrefid !== 'undefined' ? taskrefid : undefined;
                if (name === 'cpi') return typeof cpi !== 'undefined' ? cpi : undefined;
                if (name === 'enc') return typeof enc !== 'undefined' ? enc : undefined;
                if (name === 'openc') return typeof openc !== 'undefined' ? openc : undefined;
                if (name === '_jsBridgeReady') return typeof _jsBridgeReady !== 'undefined' ? _jsBridgeReady : undefined;
            } catch (_) {}
            try { return w[name]; } catch (_) {}
            return undefined;
        }

        function getPre() {
            var pre = read('preEnter');
            return typeof pre === 'function' ? pre : null;
        }

        function getJq() {
            var jq = read('$');
            if (typeof jq === 'function') return jq;
            jq = read('jQuery');
            return typeof jq === 'function' ? jq : null;
        }

        function stopEvent(event) {
            if (!event) return;
            try { if (event.preventDefault) event.preventDefault(); } catch (_) {}
            try { if (event.stopPropagation) event.stopPropagation(); } catch (_) {}
            try { if (event.stopImmediatePropagation) event.stopImmediatePropagation(); } catch (_) {}
        }

        function invokePre(startEl, event, preFn) {
            var pre = typeof preFn === 'function' ? preFn : getPre();
            if (typeof pre !== 'function') return false;
            stopEvent(event);
            var now = Date.now();
            if (now - lastStartHandledAt < 500) return true;
            lastStartHandledAt = now;
            w.__cxPageLastInvoke = now;
            try {
                pre.call(startEl || w, event);
                return true;
            } catch (err) {
                try { console.error('[CX] preEnter 调用异常', err); } catch (_) {}
                return false;
            }
        }

        function onTouchStart(event) {
            var t = event && event.touches && event.touches[0];
            if (!t) { lastTouch = null; return; }
            lastTouch = { x: t.clientX, y: t.clientY, moved: false };
        }

        function onTouchMove(event) {
            var t = event && event.touches && event.touches[0];
            if (!t || !lastTouch) return;
            if (Math.abs(t.clientX - lastTouch.x) > 12 || Math.abs(t.clientY - lastTouch.y) > 12) {
                lastTouch.moved = true;
            }
        }

        function onStartEvent(event) {
            var target = event && event.target;
            if (target && target.nodeType === 3) target = target.parentElement;
            if (!target || typeof target.closest !== 'function') return;
            var startEl = null;
            try { startEl = target.closest('#start'); } catch (_) {}
            if (!startEl) return;
            if (event.type === 'touchend') {
                if (!lastTouch || lastTouch.moved) { lastTouch = null; return; }
                lastTouch = null;
            }
            if (typeof getPre() !== 'function') return;
            invokePre(startEl, event);
        }

        function bindJq(startEl) {
            var pre = getPre();
            var jq = getJq();
            if (typeof pre !== 'function' || !jq) return false;
            try {
                var $start = jq(startEl);
                if (!$start || !$start.length) return false;
                if (typeof jqHandler !== 'function') {
                    jqHandler = function (event) {
                        var actual = event && event.originalEvent ? event.originalEvent : event;
                        if (typeof getPre() === 'function' && Date.now() - lastStartHandledAt >= 500) {
                            invokePre(startEl, actual);
                        }
                        if (event) {
                            try { event.preventDefault(); } catch (_) {}
                            try { event.stopPropagation(); } catch (_) {}
                        }
                        return false;
                    };
                }
                var onlyOurs = false;
                try {
                    var data = jq._data ? jq._data(startEl, 'events') : null;
                    var tapList = data && data.tap ? data.tap : [];
                    var clickList = data && data.click ? data.click : [];
                    onlyOurs = tapList.length === 1 && clickList.length === 1 &&
                        tapList[0] && tapList[0].handler === jqHandler &&
                        clickList[0] && clickList[0].handler === jqHandler;
                } catch (_) {}
                if (!onlyOurs) {
                    $start.off('tap').off('click');
                    $start.on('tap', jqHandler).on('click', jqHandler);
                }
                return true;
            } catch (_) {
                return false;
            }
        }

        function ensureConfirmWrapper() {
            if (typeof confirmWrapper !== 'function') {
                confirmWrapper = function () {
                    var pre = getPre();
                    if (typeof pre === 'function') return pre.apply(this, arguments);
                    return undefined;
                };
            }
            var current;
            try { current = w.confirmEnterPop; } catch (_) {}
            if (current !== confirmWrapper) {
                try { w.confirmEnterPop = confirmWrapper; } catch (_) {}
            }
            return confirmWrapper;
        }

        function ensureNavPointerStyle() {
            if (navPointerStyleAdded) return;
            navPointerStyleAdded = true;
            try {
                var style = document.createElement('style');
                style.id = 'cx-nav-pointer-events';
                style.textContent = '.turnPage,.turnPage a,#preQuestion,#nextQuestion,#topreview1,#topreview2,.answerSheetBox,.answerSheetBox a,.answerSheetBox .nav-revise{pointer-events:auto !important;}';
                var target = document.head || document.documentElement || document.body;
                if (!target) { navPointerStyleAdded = false; return; }
                target.appendChild(style);
            } catch (_) { navPointerStyleAdded = false; }
        }

        function ensureExamNavigationHooks() {
            var currentLock = null;
            try { currentLock = w.lockSubmit; } catch (_) {}
            if (typeof currentLock === 'function' && !currentLock.__cxNavLockWrapped) {
                var origLock = currentLock;
                var wrappedLock = function (lock, timeout) {
                    var ret = origLock.apply(this, arguments);
                    if (lock) {
                        var ms = (timeout === undefined || timeout === null) ? 5200 : Number(timeout);
                        if (!isFinite(ms) || ms < 10000) {
                            try { w.__cxFinalSubmitLocked = false; } catch (_) {}
                            ensureNavPointerStyle();
                        } else {
                            try { w.__cxFinalSubmitLocked = true; } catch (_) {}
                        }
                    } else {
                        try { w.__cxFinalSubmitLocked = false; } catch (_) {}
                    }
                    return ret;
                };
                wrappedLock.__cxNavLockWrapped = true;
                wrappedLock.__cxOrig = origLock;
                try { w.lockSubmit = wrappedLock; } catch (_) {}
                if (w.lockSubmit !== wrappedLock) {
                    try {
                        Object.defineProperty(w, 'lockSubmit', {
                            configurable: true,
                            writable: true,
                            value: wrappedLock
                        });
                    } catch (_) {}
                }
            }

            var currentSubmit = null;
            try { currentSubmit = w.submitForm; } catch (_) {}
            if (typeof currentSubmit === 'function' && !currentSubmit.__cxNavSubmitWrapped) {
                var origSubmit = currentSubmit;
                var wrappedSubmit = function (tempSave, callback) {
                    var self = this;
                    var args = arguments;
                    if (!tempSave || typeof callback !== 'function') {
                        return origSubmit.apply(self, args);
                    }
                    var savingFlag = false;
                    try {
                        savingFlag = !!(w.Ueditor_Edit_Timed_Saving || w.Ueditor_LocalCache_Saving || w.Ueditor_Attachment_Saving);
                    } catch (_) {}
                    if (w.__cxFinalSubmitLocked) return undefined;

                    var lockedNow = false;
                    var ajaxNow = false;
                    try { lockedNow = !!w.submitOnce; } catch (_) {}
                    try { ajaxNow = !!w.submitAjaxHandle; } catch (_) {}
                    if (!lockedNow && !ajaxNow && !savingFlag) return origSubmit.apply(self, args);

                    var startedAt = Date.now();
                    var done = false;
                    var navToken = ++pendingNavToken;
                    var retry = function () {
                        if (done) return;
                        if (navToken !== pendingNavToken) { done = true; return; }
                        try {
                            if (w.__cxFinalSubmitLocked) { done = true; return; }
                        } catch (_) {}
                        var locked = false;
                        var ajaxPending = false;
                        var savingNow = false;
                        try { locked = !!w.submitOnce; } catch (_) {}
                        try { ajaxPending = !!w.submitAjaxHandle; } catch (_) {}
                        try {
                            savingNow = !!(w.Ueditor_Edit_Timed_Saving || w.Ueditor_LocalCache_Saving || w.Ueditor_Attachment_Saving);
                        } catch (_) {}
                        var elapsed = Date.now() - startedAt;
                        var savingStalled = savingNow && !ajaxPending && elapsed >= 2600;
                        if ((locked || ajaxPending || (savingNow && !savingStalled)) && elapsed < 7000) {
                            setTimeout(retry, 80);
                            return;
                        }
                        if (locked || ajaxPending || savingNow) {
                            try { if (typeof w.lockSubmit === 'function') w.lockSubmit(false); } catch (_) {}
                            try { w.submitOnce = false; } catch (_) {}
                            try { w.submitAjaxHandle = null; } catch (_) {}
                            try {
                                w.Ueditor_Edit_Timed_Saving = false;
                                w.Ueditor_LocalCache_Saving = false;
                                w.Ueditor_Attachment_Saving = false;
                            } catch (_) {}
                        }
                        done = true;
                        if (navToken !== pendingNavToken) return;
                        try {
                            return origSubmit.apply(self, args);
                        } catch (err) {
                            try { console.error('[CX] 延迟切题提交异常', err); } catch (_) {}
                        }
                    };
                    setTimeout(retry, 80);
                    return undefined;
                };
                wrappedSubmit.__cxNavSubmitWrapped = true;
                wrappedSubmit.__cxOrig = origSubmit;
                try { w.submitForm = wrappedSubmit; } catch (_) {}
                if (w.submitForm !== wrappedSubmit) {
                    try {
                        Object.defineProperty(w, 'submitForm', {
                            configurable: true,
                            writable: true,
                            value: wrappedSubmit
                        });
                    } catch (_) {}
                }
            }

            try {
                if (!w.submitOnce) w.__cxFinalSubmitLocked = false;
            } catch (_) {}
            ensureNavPointerStyle();
        }

        function onPrevQuestionClick(event) {
            var target = event && event.target;
            if (target && target.nodeType === 3) target = target.parentElement;
            if (!target || typeof target.closest !== 'function') return;
            var prevEl = null;
            try { prevEl = target.closest('#preQuestion, .turnPage a.prev'); } catch (_) {}
            if (!prevEl) return;
            try {
                if (prevEl.tagName && prevEl.tagName.toLowerCase() !== 'a') return;
                if (prevEl.classList && prevEl.classList.contains('noPrev')) return;
            } catch (_) {}
            if (typeof w.getTheNextQuestion !== 'function') return;
            var now = Date.now();
            if (now - lastPrevHandledAt < 500) return;
            lastPrevHandledAt = now;
            stopEvent(event);
            try { w.getTheNextQuestion(prevEl, -1); } catch (err) {
                try { console.error('[CX] 上一题跳转异常', err); } catch (_) {}
            }
        }

        function sync() {
            var startEl = document.querySelector('#start');
            if (startEl) {
                try {
                    if (startEl.getAttribute('aria-hidden') === 'true') startEl.removeAttribute('aria-hidden');
                } catch (_) {}
                bindJq(startEl);
            }
            ensureConfirmWrapper();
            ensureExamNavigationHooks();
        }

        var api = {
            read: read,
            getPreEnter: getPre,
            getJQuery: getJq,
            invokePreEnter: function (startEl, event) {
                return invokePre(startEl || document.querySelector('#start'), event || null);
            },
            sync: sync,
            getConfirmWrapper: ensureConfirmWrapper
        };
        try {
            Object.defineProperty(w, '__CX_PAGE_HELPER__', {
                configurable: true,
                enumerable: false,
                get: function () { return api; },
                set: function () {}
            });
        } catch (_) {
            try { w.__CX_PAGE_HELPER__ = api; } catch (_) {}
        }

        ['click', 'tap', 'touchend'].forEach(function (type) {
            try { w.addEventListener(type, onStartEvent, true); } catch (_) {}
            try { document.addEventListener(type, onStartEvent, true); } catch (_) {}
        });
        try { w.addEventListener('click', onPrevQuestionClick, true); } catch (_) {}
        try { document.addEventListener('click', onPrevQuestionClick, true); } catch (_) {}
        try { document.addEventListener('touchstart', onTouchStart, true); } catch (_) {}
        try { document.addEventListener('touchmove', onTouchMove, true); } catch (_) {}

        try { w.setInterval(sync, 250); } catch (_) {}
        try { document.addEventListener('DOMContentLoaded', sync, true); } catch (_) {}
        try { w.addEventListener('load', sync, true); } catch (_) {}
        try { w.addEventListener('popstate', sync, true); } catch (_) {}
        try { w.addEventListener('hashchange', sync, true); } catch (_) {}
        sync();
    }

    function injectPageContextHelper() {
        if (getPageHelper()) return true;
        var target = null;
        try { target = document.head || document.documentElement || document.body; } catch (_) {}
        if (!target || typeof document.createElement !== 'function') return false;
        var src = '(' + pageContextHelper.toString() + ')();';
        try {
            var script = document.createElement('script');
            script.textContent = src;
            target.appendChild(script);
            if (script.parentNode) script.parentNode.removeChild(script);
        } catch (_) {}
        if (getPageHelper()) return true;
        try {
            if (PAGE_WIN && typeof PAGE_WIN.eval === 'function') {
                PAGE_WIN.eval(src);
            }
        } catch (_) {}
        return !!getPageHelper();
    }

    function getPageBinding(name) {
        if (!PAGE_IDENTIFIER_RE.test(String(name || ''))) return undefined;
        let value;
        let fallback;
        try {
            value = PAGE_WIN[name];
            if (value !== undefined && value !== null) return value;
            fallback = value;
        } catch (_) {}
        const helper = getPageHelper();
        if (helper && typeof helper.read === 'function') {
            try {
                value = helper.read(name);
                if (value !== undefined && value !== null) return value;
                if (value === null) fallback = null;
            } catch (_) {}
        }
        try {
            if (PAGE_WIN && typeof PAGE_WIN.eval === 'function') {
                value = PAGE_WIN.eval('(typeof ' + name + ' !== "undefined" ? ' + name + ' : undefined)');
                if (value !== undefined && value !== null) return value;
            }
        } catch (_) {}
        try {
            if (PAGE_WIN && typeof PAGE_WIN.Function === 'function') {
                const reader = PAGE_WIN.Function('return (typeof ' + name + ' !== "undefined") ? ' + name + ' : undefined;');
                if (typeof reader === 'function') {
                    value = reader();
                    if (value !== undefined && value !== null) return value;
                }
            }
        } catch (_) {}
        return fallback;
    }

    function getPageJQuery() {
        const jq = getPageBinding('$');
        if (typeof jq === 'function') return jq;
        const jQuery = getPageBinding('jQuery');
        return typeof jQuery === 'function' ? jQuery : null;
    }

    function getJsBridgeCandidate() {
        const bridge = getPageBinding('jsBridge');
        if (bridge && (typeof bridge === 'object' || typeof bridge === 'function')) return bridge;
        try {
            if (PAGE_WIN.jscontext && PAGE_WIN.jscontext.jsBridge) return PAGE_WIN.jscontext.jsBridge;
        } catch (_) {}
        try {
            if (PAGE_WIN.jsContext && PAGE_WIN.jsContext.jsBridge) return PAGE_WIN.jsContext.jsBridge;
        } catch (_) {}
        return null;
    }

    function getAndroidBridgeCandidate() {
        const bridge = getPageBinding('androidjsbridge');
        return bridge && (typeof bridge === 'object' || typeof bridge === 'function') ? bridge : null;
    }

    // ============================================================
    // 0.1 端侧签名与 SSO 加密原语（RSA-1024 / PKCS#1 v1.5 / SHA-256 / MD5）
    // ============================================================
    const CX_SSO_URLS = [
        'https://sso.chaoxing.com/apis/login/userLogin4Uname.do?_from=passport',
        'https://sso.chaoxing.com/apis/login/userLogin.do'
    ];
    const CX_SSO_URL = CX_SSO_URLS[0];
    const CX_APP_PRIV_N_HEX = 'a2894fc63143c3781cfb111092b4ea4e3e8adb7ac3209b34450de4434d517d17143fffb14c2f335d957c4f40373f50336acb86dc054cce96fd3289cde195db3636fba1c62b792cbd1f5c6376c47279b82110d0cc308efacae1ab49fa1d151776b8e9f12548988a30cd344fbec438882adfc77bcec845cce0d9fa461e1294c28b';
    const CX_APP_PRIV_D_HEX = '7411dcbf2b153a34bf7567a54f2f1517d53ff22683cbf829e69a5a04d9e5349053acb45b178da97fce2d9ca6be0d5fa7a83f39ca4b9aa2f95e4d45ed99881ba73f84a237a599be4c182f85c2641125b2d756dffa9d578156b4282d06aa5a71f39a9bd753f9dd2adab0389db6e95ce5a120260a7da0411be0bc20f6467d9461d1';
    const CX_RSA_PRIV_N = BigInt('0x' + CX_APP_PRIV_N_HEX);
    const CX_RSA_PRIV_D = BigInt('0x' + CX_APP_PRIV_D_HEX);
    const CX_SSO_PUB_N_HEX = 'bbf5df0eb748426f1c522120bac7c482c1306ca454b394b28725462aa0536ed534916b0e2111890e9ef11a2f5572a3157a1d7703af3c18bda15969968f40f1677c21d9cb9750c3172689f8121ea4bea0a5f0e3462ce1c548aa753977dd12ec459245d060957e3cf6396a55a35c412903c764d8982f836c0abd155fc1534f4849';
    const CX_SSO_PUB_N = BigInt('0x' + CX_SSO_PUB_N_HEX);
    const CX_SSO_PUB_E = BigInt(65537);
    const CX_SHA256_K = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    const CX_B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

    function utf8Encode(str) {
        str = String(str);
        try {
            if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
            if (PAGE_WIN.TextEncoder) return new PAGE_WIN.TextEncoder().encode(str);
        } catch (_) {}
        const out = [];
        for (let i = 0; i < str.length; i++) {
            let code = str.charCodeAt(i);
            if (code >= 0xD800 && code <= 0xDBFF && i + 1 < str.length) {
                const next = str.charCodeAt(i + 1);
                if (next >= 0xDC00 && next <= 0xDFFF) {
                    code = 0x10000 + ((code - 0xD800) << 10) + (next - 0xDC00);
                    i++;
                }
            }
            if (code < 0x80) {
                out.push(code);
            } else if (code < 0x800) {
                out.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
            } else if (code < 0x10000) {
                out.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
            } else {
                out.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 0x3F), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
            }
        }
        return new Uint8Array(out);
    }

    function utf8Decode(bytes) {
        bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
        try {
            if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
            if (PAGE_WIN.TextDecoder) return new PAGE_WIN.TextDecoder('utf-8').decode(bytes);
        } catch (_) {}
        let out = '';
        for (let i = 0; i < bytes.length;) {
            const b = bytes[i++];
            let code;
            if (b < 0x80) {
                code = b;
            } else if ((b & 0xE0) === 0xC0) {
                code = ((b & 0x1F) << 6) | (bytes[i++] & 0x3F);
            } else if ((b & 0xF0) === 0xE0) {
                code = ((b & 0x0F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F);
            } else {
                code = ((b & 0x07) << 18) | ((bytes[i++] & 0x3F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F);
            }
            if (code > 0xFFFF) {
                code -= 0x10000;
                out += String.fromCharCode(0xD800 + (code >> 10), 0xDC00 + (code & 0x3FF));
            } else {
                out += String.fromCharCode(code);
            }
        }
        return out;
    }

    function b64encode(bytes) {
        const chars = CX_B64_CHARS;
        let out = '';
        let i = 0;
        for (; i + 2 < bytes.length; i += 3) {
            const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
            out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63] + chars[(n >> 6) & 63] + chars[n & 63];
        }
        if (i < bytes.length) {
            const rem = bytes.length - i;
            const n = (bytes[i] << 16) | ((rem > 1 ? bytes[i + 1] : 0) << 8);
            out += chars[(n >> 18) & 63] + chars[(n >> 12) & 63];
            out += rem > 1 ? chars[(n >> 6) & 63] : '=';
            out += '=';
        }
        return out;
    }

    function b64decode(str) {
        const chars = CX_B64_CHARS;
        str = String(str || '').replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
        while (str.length % 4) str += '=';
        const bytes = [];
        for (let i = 0; i < str.length; i += 4) {
            const c0 = chars.indexOf(str[i]);
            const c1 = chars.indexOf(str[i + 1]);
            const c2 = str[i + 2] === '=' ? -1 : chars.indexOf(str[i + 2]);
            const c3 = str[i + 3] === '=' ? -1 : chars.indexOf(str[i + 3]);
            if (c0 < 0 || c1 < 0) continue;
            bytes.push((c0 << 2) | (c1 >> 4));
            if (c2 >= 0) bytes.push(((c1 & 15) << 4) | (c2 >> 2));
            if (c2 >= 0 && c3 >= 0) bytes.push(((c2 & 3) << 6) | c3);
        }
        return new Uint8Array(bytes);
    }
    function md5bytes(bytes) {
        function rl(x, c) { return (x << c) | (x >>> (32 - c)); }
        function au(x, y) { return (x + y) >>> 0; }
        function cmn(q, a, b, x, s, t) { return au(rl(au(au(a, q), au(x, t)), s), b); }
        function ff(a, b, c, d, x, s, t) { return cmn((b & c) | ((~b) & d), a, b, x, s, t); }
        function gg(a, b, c, d, x, s, t) { return cmn((b & d) | (c & (~d)), a, b, x, s, t); }
        function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t); }
        function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | (~d)), a, b, x, s, t); }
        const len = bytes.length;
        const bitLen = len * 8;
        const paddedLen = (((len + 8) >> 6) + 1) << 6;
        const m = new Uint8Array(paddedLen);
        m.set(bytes);
        m[len] = 0x80;
        const hi = Math.floor(bitLen / 0x100000000);
        const lo = bitLen >>> 0;
        m[paddedLen - 8] = lo & 255;
        m[paddedLen - 7] = (lo >>> 8) & 255;
        m[paddedLen - 6] = (lo >>> 16) & 255;
        m[paddedLen - 5] = (lo >>> 24) & 255;
        m[paddedLen - 4] = hi & 255;
        m[paddedLen - 3] = (hi >>> 8) & 255;
        m[paddedLen - 2] = (hi >>> 16) & 255;
        m[paddedLen - 1] = (hi >>> 24) & 255;
        let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
        const X = new Int32Array(16);
        for (let off = 0; off < paddedLen; off += 64) {
            for (let i = 0; i < 16; i++) {
                X[i] = (m[off + i * 4]) | (m[off + i * 4 + 1] << 8) | (m[off + i * 4 + 2] << 16) | (m[off + i * 4 + 3] << 24);
            }
            let a = a0, b = b0, c = c0, d = d0;
            a = ff(a, b, c, d, X[0], 7, -680876936); d = ff(d, a, b, c, X[1], 12, -389564586); c = ff(c, d, a, b, X[2], 17, 606105819); b = ff(b, c, d, a, X[3], 22, -1044525330);
            a = ff(a, b, c, d, X[4], 7, -176418897); d = ff(d, a, b, c, X[5], 12, 1200080426); c = ff(c, d, a, b, X[6], 17, -1473231341); b = ff(b, c, d, a, X[7], 22, -45705983);
            a = ff(a, b, c, d, X[8], 7, 1770035416); d = ff(d, a, b, c, X[9], 12, -1958414417); c = ff(c, d, a, b, X[10], 17, -42063); b = ff(b, c, d, a, X[11], 22, -1990404162);
            a = ff(a, b, c, d, X[12], 7, 1804603682); d = ff(d, a, b, c, X[13], 12, -40341101); c = ff(c, d, a, b, X[14], 17, -1502002290); b = ff(b, c, d, a, X[15], 22, 1236535329);
            a = gg(a, b, c, d, X[1], 5, -165796510); d = gg(d, a, b, c, X[6], 9, -1069501632); c = gg(c, d, a, b, X[11], 14, 643717713); b = gg(b, c, d, a, X[0], 20, -373897302);
            a = gg(a, b, c, d, X[5], 5, -701558691); d = gg(d, a, b, c, X[10], 9, 38016083); c = gg(c, d, a, b, X[15], 14, -660478335); b = gg(b, c, d, a, X[4], 20, -405537848);
            a = gg(a, b, c, d, X[9], 5, 568446438); d = gg(d, a, b, c, X[14], 9, -1019803690); c = gg(c, d, a, b, X[3], 14, -187363961); b = gg(b, c, d, a, X[8], 20, 1163531501);
            a = gg(a, b, c, d, X[13], 5, -1444681467); d = gg(d, a, b, c, X[2], 9, -51403784); c = gg(c, d, a, b, X[7], 14, 1735328473); b = gg(b, c, d, a, X[12], 20, -1926607734);
            a = hh(a, b, c, d, X[5], 4, -378558); d = hh(d, a, b, c, X[8], 11, -2022574463); c = hh(c, d, a, b, X[11], 16, 1839030562); b = hh(b, c, d, a, X[14], 23, -35309556);
            a = hh(a, b, c, d, X[1], 4, -1530992060); d = hh(d, a, b, c, X[4], 11, 1272893353); c = hh(c, d, a, b, X[7], 16, -155497632); b = hh(b, c, d, a, X[10], 23, -1094730640);
            a = hh(a, b, c, d, X[13], 4, 681279174); d = hh(d, a, b, c, X[0], 11, -358537222); c = hh(c, d, a, b, X[3], 16, -722521979); b = hh(b, c, d, a, X[6], 23, 76029189);
            a = hh(a, b, c, d, X[9], 4, -640364487); d = hh(d, a, b, c, X[12], 11, -421815835); c = hh(c, d, a, b, X[15], 16, 530742520); b = hh(b, c, d, a, X[2], 23, -995338651);
            a = ii(a, b, c, d, X[0], 6, -198630844); d = ii(d, a, b, c, X[7], 10, 1126891415); c = ii(c, d, a, b, X[14], 15, -1416354905); b = ii(b, c, d, a, X[5], 21, -57434055);
            a = ii(a, b, c, d, X[12], 6, 1700485571); d = ii(d, a, b, c, X[3], 10, -1894986606); c = ii(c, d, a, b, X[10], 15, -1051523); b = ii(b, c, d, a, X[1], 21, -2054922799);
            a = ii(a, b, c, d, X[8], 6, 1873313359); d = ii(d, a, b, c, X[15], 10, -30611744); c = ii(c, d, a, b, X[6], 15, -1560198380); b = ii(b, c, d, a, X[13], 21, 1309151649);
            a = ii(a, b, c, d, X[4], 6, -145523070); d = ii(d, a, b, c, X[11], 10, -1120210379); c = ii(c, d, a, b, X[2], 15, 718787259); b = ii(b, c, d, a, X[9], 21, -343485551);
            a0 = au(a0, a); b0 = au(b0, b); c0 = au(c0, c); d0 = au(d0, d);
        }
        function toLE(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
        const out = toLE(a0).concat(toLE(b0), toLE(c0), toLE(d0));
        return out.map(x => x.toString(16).padStart(2, '0')).join('');
    }

    function md5(str) {
        return md5bytes(utf8Encode(str));
    }
    function sha256Bytes(bytes) {
        const K = CX_SHA256_K;
        function rotr(x, c) { return ((x >>> c) | (x << (32 - c))) >>> 0; }
        const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19].map(v => v >>> 0);
        const len = bytes.length;
        const bitLen = len * 8;
        const paddedLen = (((len + 9) + 63) >> 6) << 6;
        const m = new Uint8Array(paddedLen);
        m.set(bytes);
        m[len] = 0x80;
        const hi = Math.floor(bitLen / 0x100000000);
        const lo = bitLen >>> 0;
        m[paddedLen - 8] = (hi >>> 24) & 255;
        m[paddedLen - 7] = (hi >>> 16) & 255;
        m[paddedLen - 6] = (hi >>> 8) & 255;
        m[paddedLen - 5] = hi & 255;
        m[paddedLen - 4] = (lo >>> 24) & 255;
        m[paddedLen - 3] = (lo >>> 16) & 255;
        m[paddedLen - 2] = (lo >>> 8) & 255;
        m[paddedLen - 1] = lo & 255;
        const W = new Uint32Array(64);
        for (let off = 0; off < paddedLen; off += 64) {
            for (let i = 0; i < 16; i++) {
                W[i] = ((m[off + i * 4] << 24) | (m[off + i * 4 + 1] << 16) | (m[off + i * 4 + 2] << 8) | m[off + i * 4 + 3]) >>> 0;
            }
            for (let i = 16; i < 64; i++) {
                const s0 = (rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3)) >>> 0;
                const s1 = (rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10)) >>> 0;
                W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
            }
            let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
            for (let i = 0; i < 64; i++) {
                const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
                const ch = ((e & f) ^ ((~e) & g)) >>> 0;
                const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
                const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
                const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
                const t2 = (S0 + maj) >>> 0;
                h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
            }
            H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
            H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
        }
        const out = new Uint8Array(32);
        for (let i = 0; i < 8; i++) {
            out[i * 4] = (H[i] >>> 24) & 255;
            out[i * 4 + 1] = (H[i] >>> 16) & 255;
            out[i * 4 + 2] = (H[i] >>> 8) & 255;
            out[i * 4 + 3] = H[i] & 255;
        }
        return out;
    }

    function bytesToBigInt(bytes) {
        let hex = '';
        for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
        return BigInt('0x' + (hex || '0'));
    }

    function bigIntToBytes(n, len) {
        let hex = n.toString(16);
        if (hex.length % 2) hex = '0' + hex;
        const raw = new Uint8Array(hex.length / 2);
        for (let i = 0; i < raw.length; i++) raw[i] = parseInt(hex.substr(i * 2, 2), 16);
        if (!len) return raw;
        if (raw.length === len) return raw;
        if (raw.length < len) {
            const padded = new Uint8Array(len);
            padded.set(raw, len - raw.length);
            return padded;
        }
        return raw.slice(raw.length - len);
    }

    function modPow(base, exp, mod) {
        let result = BigInt(1);
        base %= mod;
        while (exp > BigInt(0)) {
            if (exp & BigInt(1)) result = (result * base) % mod;
            base = (base * base) % mod;
            exp >>= BigInt(1);
        }
        return result;
    }

    function compareKeyBytes(a, b) {
        const ab = utf8Encode(a);
        const bb = utf8Encode(b);
        const n = Math.min(ab.length, bb.length);
        for (let i = 0; i < n; i++) {
            if (ab[i] !== bb[i]) return ab[i] - bb[i];
        }
        return ab.length - bb.length;
    }

    function sortedKeys(obj) {
        return Object.keys(obj).sort(compareKeyBytes);
    }

    function formatG17(num) {
        if (!isFinite(num)) return String(num);
        if (num === 0) return '0';
        const neg = num < 0;
        num = Math.abs(num);
        const es = num.toExponential(16);
        const parts = es.split('e');
        const mant = parts[0];
        const X = parseInt(parts[1], 10);
        let res;
        if (X < -4 || X >= 17) {
            let m = mant;
            if (m.indexOf('.') !== -1) {
                m = m.replace(/0+$/, '');
                if (m.endsWith('.')) m = m.slice(0, -1);
            }
            res = m + 'e' + (X < 0 ? '-' : '+') + Math.abs(X).toString().padStart(2, '0');
        } else {
            let fixed = num.toFixed(16 - X);
            if (fixed.indexOf('.') !== -1) {
                fixed = fixed.replace(/0+$/, '');
                if (fixed.endsWith('.')) fixed = fixed.slice(0, -1);
            }
            res = fixed;
        }
        if (res.indexOf('.') === -1 && res.indexOf('e') === -1) res += '.0';
        return (neg ? '-' : '') + res;
    }

    function asString(value) {
        if (value === null || value === undefined) return '';
        if (typeof value === 'string') return value;
        if (typeof value === 'boolean') return value ? 'true' : 'false';
        if (typeof value === 'number') {
            if (Number.isInteger(value)) return String(value);
            return formatG17(value);
        }
        return String(value);
    }

    function plainString(value) {
        if (value === null || value === undefined) return '';
        if (typeof value === 'string') return value;
        if (typeof value === 'boolean') return value ? 'true' : 'false';
        if (typeof value === 'number') return String(value);
        return String(value);
    }

    function assertFlatSignatureData(dataObj) {
        const keys = Object.keys(dataObj);
        for (let i = 0; i < keys.length; i++) {
            const value = dataObj[keys[i]];
            if (value !== null && typeof value === 'object') {
                throw new Error('签名数据包含嵌套对象/数组: ' + keys[i]);
            }
        }
    }
    function webRequestSign(dataObj, n, d) {
        const mod = n || CX_RSA_PRIV_N;
        const exp = d || CX_RSA_PRIV_D;
        const keys = sortedKeys(dataObj);
        let plain = '';
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            plain += k + asString(dataObj[k]);
        }
        const hash = sha256Bytes(utf8Encode(plain));
        const digestInfo = [0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00, 0x04, 0x20];
        const T = new Uint8Array(digestInfo.length + hash.length);
        T.set(digestInfo, 0);
        T.set(hash, digestInfo.length);
        const kLen = 128;
        const EM = new Uint8Array(kLen);
        EM[0] = 0x00;
        EM[1] = 0x01;
        const psLen = kLen - T.length - 3;
        for (let i = 0; i < psLen; i++) EM[2 + i] = 0xff;
        EM[2 + psLen] = 0x00;
        EM.set(T, 3 + psLen);
        const signature = modPow(bytesToBigInt(EM), exp, mod);
        return b64encode(bigIntToBytes(signature, kLen));
    }

    function cxRandomBytes(len) {
        const out = new Uint8Array(len);
        let cryptoObj = null;
        try {
            cryptoObj = PAGE_WIN.crypto || (typeof crypto !== 'undefined' ? crypto : null);
        } catch (_) {}
        if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
            try {
                cryptoObj.getRandomValues(out);
                return out;
            } catch (_) {}
        }
        for (let i = 0; i < len; i++) out[i] = Math.floor(Math.random() * 256);
        return out;
    }

    function rsaPublicEncrypt(plainText, n, e) {
        const mod = n || CX_SSO_PUB_N;
        const exp = e || CX_SSO_PUB_E;
        const data = utf8Encode(plainText);
        const kLen = 128;
        const maxChunk = kLen - 11;
        const blocks = Math.max(1, Math.ceil(data.length / maxChunk));
        const out = new Uint8Array(blocks * kLen);
        for (let block = 0; block < blocks; block++) {
            const off = block * maxChunk;
            const chunk = data.slice(off, Math.min(off + maxChunk, data.length));
            const em = new Uint8Array(kLen);
            em[0] = 0x00;
            em[1] = 0x02;
            const psLen = kLen - chunk.length - 3;
            const ps = cxRandomBytes(psLen);
            for (let i = 0; i < psLen; i++) {
                let b = ps[i];
                while (b === 0) {
                    b = cxRandomBytes(1)[0];
                }
                em[2 + i] = b;
            }
            em[2 + psLen] = 0x00;
            em.set(chunk, 3 + psLen);
            const c = modPow(bytesToBigInt(em), exp, mod);
            out.set(bigIntToBytes(c, kLen), block * kLen);
        }
        return b64encode(out);
    }

    function rsaPublicRecover(b64Text, n, e) {
        const mod = n || CX_SSO_PUB_N;
        const exp = e || CX_SSO_PUB_E;
        const raw = b64decode(b64Text);
        if (!raw.length) throw new Error('clientId 为空');
        const kLen = 128;
        let text = '';
        for (let off = 0; off < raw.length; off += kLen) {
            const block = raw.slice(off, Math.min(off + kLen, raw.length));
            if (block.length !== kLen) throw new Error('clientId RSA 块长度异常: ' + block.length);
            const m = modPow(bytesToBigInt(block), exp, mod);
            const em = bigIntToBytes(m, kLen);
            if (em[0] !== 0x00 || (em[1] !== 0x01 && em[1] !== 0x02)) {
                throw new Error('clientId RSA 填充头无效');
            }
            let sep = -1;
            for (let i = 2; i < em.length; i++) {
                if (em[i] === 0x00) {
                    sep = i;
                    break;
                }
            }
            if (sep < 0) throw new Error('clientId RSA 填充分隔符缺失');
            text += utf8Decode(em.slice(sep + 1));
        }
        return text;
    }
    function getOrCreateDeviceUniqueId() {
        const key = 'cx_exam_helper_device_unique_id_v1';
        try {
            const saved = GM_getValue(key, null);
            if (typeof saved === 'string' && /^[0-9a-f]{32}$/i.test(saved)) return saved.toLowerCase();
        } catch (_) {}
        let uid = '';
        try {
            const bytes = cxRandomBytes(16);
            uid = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
        } catch (_) {}
        if (!/^[0-9a-f]{32}$/.test(uid)) {
            uid = '';
            while (uid.length < 32) uid += Math.floor(Math.random() * 16).toString(16);
        }
        try { GM_setValue(key, uid); } catch (_) {}
        return uid;
    }

    function buildDeviceInfo() {
        return {
            platform: 'android',
            app_name: 'com.chaoxing.mobile',
            app_ver: '7.0.6',
            mediaDrmId: '',
            cdtype: '',
            os_name: 'Android',
            os_ver: '13',
            os_lang: 'zh_CN',
            cpu_ar: 'arm64-v8a',
            resolution: '1080x2400',
            brand: 'google',
            hardware: 'panther',
            board: 'panther',
            dpi: '420',
            device_id: getOrCreateDeviceUniqueId(),
            oaid: '',
            cdid: '',
            time_stamp: Date.now()
        };
    }

    function getCookieValue(name) {
        try {
            const cookies = String(document.cookie || '').split(';');
            for (let i = 0; i < cookies.length; i++) {
                const part = cookies[i].trim();
                const idx = part.indexOf('=');
                if (idx === -1) continue;
                if (part.slice(0, idx) === name) {
                    const val = part.slice(idx + 1);
                    try { return decodeURIComponent(val); } catch (_) { return val; }
                }
            }
        } catch (_) {}
        return '';
    }

    function parseJsonSafe(text) {
        if (typeof text !== 'string') return null;
        try { return JSON.parse(text); } catch (_) { return null; }
    }

    function findClientIdInObject(obj, depth) {
        if (!obj || typeof obj !== 'object' || depth > 5) return '';
        if (typeof obj.clientId === 'string' && obj.clientId.trim().length >= 80) {
            return obj.clientId.trim();
        }
        const keys = Object.keys(obj);
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            const v = obj[k];
            if (typeof v === 'string') {
                const trimmed = v.trim();
                if (k === 'clientId' && trimmed.length >= 80) return trimmed;
                if ((k === 'msg' || k === 'data' || k === 'result') && trimmed.indexOf('clientId') !== -1) {
                    const nested = parseJsonSafe(trimmed);
                    if (nested && typeof nested === 'object') {
                        const found = findClientIdInObject(nested, depth + 1);
                        if (found) return found;
                    }
                }
                if (k === 'msg' && trimmed.length >= 120 && /^[A-Za-z0-9+/=_-]+$/.test(trimmed)) {
                    return trimmed;
                }
            } else if (v && typeof v === 'object') {
                const found = findClientIdInObject(v, depth + 1);
                if (found) return found;
            }
        }
        return '';
    }

    function summarizeSsoResponse(text, obj) {
        if (obj && typeof obj === 'object') {
            const parts = [];
            ['result', 'status', 'errorCode', 'errorMsg', 'message', 'msg'].forEach(function (k) {
                if (obj[k] != null && typeof obj[k] !== 'object') parts.push(k + '=' + String(obj[k]).slice(0, 80));
            });
            if (parts.length) return parts.join(', ');
        }
        return String(text || '').replace(/\s+/g, ' ').slice(0, 160);
    }

    function extractClientIdFromSsoText(text) {
        const trimmed = String(text || '').trim();
        const parsed = parseJsonSafe(trimmed);
        let clientId = '';
        if (parsed && typeof parsed === 'object') clientId = findClientIdInObject(parsed, 0);
        if (!clientId && trimmed.length >= 120 && /^[A-Za-z0-9+/=_-]+$/.test(trimmed)) clientId = trimmed;
        if (!clientId) throw new Error('SSO 响应缺少 clientId（' + summarizeSsoResponse(trimmed, parsed) + '）');
        return clientId;
    }
    function gmXhrRequest(options) {
        const gmDirect = (typeof GM_xmlhttpRequest === 'function')
            ? GM_xmlhttpRequest
            : (PAGE_WIN && typeof PAGE_WIN.GM_xmlhttpRequest === 'function' ? PAGE_WIN.GM_xmlhttpRequest : null);
        if (gmDirect) {
            return new Promise(function (resolve, reject) {
                try {
                    gmDirect(Object.assign({}, options, {
                        onload: function (res) { resolve(res); },
                        onerror: function () { reject(new Error('GM_xmlhttpRequest 网络错误')); },
                        ontimeout: function () { reject(new Error('GM_xmlhttpRequest 请求超时')); }
                    }));
                } catch (e) {
                    reject(e);
                }
            });
        }
        if (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function') {
            return new Promise(function (resolve, reject) {
                try {
                    const ret = GM.xmlHttpRequest(Object.assign({}, options, {
                        onload: function (res) { resolve(res); },
                        onerror: function () { reject(new Error('GM.xmlHttpRequest 网络错误')); },
                        ontimeout: function () { reject(new Error('GM.xmlHttpRequest 请求超时')); }
                    }));
                    if (ret && typeof ret.then === 'function') ret.then(resolve, reject);
                } catch (e) {
                    reject(e);
                }
            });
        }
        return Promise.reject(new Error('GM_xmlhttpRequest 不可用'));
    }

    function fetchSsoClientId(url, body) {
        const fetchFn = (typeof fetch === 'function')
            ? fetch
            : (PAGE_WIN && typeof PAGE_WIN.fetch === 'function' ? PAGE_WIN.fetch.bind(PAGE_WIN) : null);
        if (!fetchFn) return Promise.reject(new Error('浏览器不支持 fetch'));
        log('[SSO] 使用 fetch 回退（需要跨域与 Cookie 支持）');
        return fetchFn(url, {
            method: 'POST',
            credentials: 'include',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'com.chaoxing.mobile',
                'Accept': 'application/json, text/plain, */*'
            },
            body: body
        }).then(function (resp) {
            if (!resp.ok) throw new Error('SSO HTTP ' + resp.status);
            return resp.text();
        }).then(function (text) {
            return extractClientIdFromSsoText(text);
        });
    }

    function ssoFetchClientId() {
        const deviceJson = JSON.stringify(buildDeviceInfo());
        const encrypted = rsaPublicEncrypt(deviceJson);
        const body = 'data=' + encodeURIComponent(encrypted);
        const headers = {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'X-Requested-With': 'com.chaoxing.mobile',
            'Accept': 'application/json, text/plain, */*'
        };
        if (runtime.spoofUa) headers['User-Agent'] = runtime.spoofUa;
        function attemptGm(url) {
            return gmXhrRequest({
                method: 'POST',
                url: url,
                headers: headers,
                data: body,
                timeout: 15000,
                withCredentials: true
            }).then(function (res) {
                const status = res && typeof res.status === 'number' ? res.status : 0;
                const text = res
                    ? (typeof res.responseText === 'string' ? res.responseText : (typeof res.response === 'string' ? res.response : ''))
                    : '';
                if (status && (status < 200 || status >= 300)) {
                    throw new Error('SSO HTTP ' + status);
                }
                return extractClientIdFromSsoText(text);
            });
        }
        function attemptUrl(url) {
            log('[SSO] 正在用当前会话换取 cid/sc: ' + url);
            return attemptGm(url).catch(function (gmErr) {
                const gmMsg = gmErr && gmErr.message ? gmErr.message : String(gmErr);
                log('[SSO] GM 请求失败（' + gmMsg + '），尝试 fetch 回退');
                return fetchSsoClientId(url, body).catch(function (fetchErr) {
                    const fetchMsg = fetchErr && fetchErr.message ? fetchErr.message : String(fetchErr);
                    throw new Error('GM: ' + gmMsg + '；fetch: ' + fetchMsg);
                });
            });
        }
        const errors = [];
        let idx = 0;
        function next() {
            if (idx >= CX_SSO_URLS.length) {
                return Promise.reject(new Error('SSO 全部接口失败: ' + errors.join(' | ')));
            }
            const url = CX_SSO_URLS[idx++];
            return attemptUrl(url).catch(function (err) {
                const msg = err && err.message ? err.message : String(err);
                errors.push(url + ' => ' + msg);
                return next();
            });
        }
        return next();
    }

    function decryptClientId(clientId) {
        const rawText = rsaPublicRecover(clientId);
        const parsed = parseJsonSafe(rawText);
        if (!parsed || typeof parsed !== 'object') {
            throw new Error('clientId 解密结果不是 JSON: ' + String(rawText || '').slice(0, 80));
        }
        const cid = parsed.cid != null ? String(parsed.cid) : '';
        const sc = parsed.sc != null ? String(parsed.sc) : '';
        if (!cid || !sc) throw new Error('clientId 解密结果缺少 cid/sc');
        return { cid: cid, sc: sc, _t: parsed._t != null ? String(parsed._t) : '' };
    }

    function getRuntimeCreds() {
        return { cid: runtime.cxcid, sc: runtime.sc, t: runtime.credsT, clientId: runtime.clientId };
    }

    function clearRuntimeCredentials() {
        runtime.clientId = null;
        runtime.cxcid = null;
        runtime.sc = null;
        runtime.credsT = null;
        runtime.credsReady = false;
        runtime.credsError = null;
        runtime.credsGeneration++;
        runtime.credsPromise = null;
    }

    function applyRuntimeCredentials(clientId, creds, source) {
        if (!creds || !creds.cid || !creds.sc) throw new Error('凭据缺少 cid/sc');
        runtime.clientId = clientId;
        runtime.cxcid = String(creds.cid);
        runtime.sc = String(creds.sc);
        runtime.credsT = creds._t != null ? String(creds._t) : '';
        runtime.credsReady = true;
        runtime.credsFetching = false;
        runtime.credsError = null;
        runtime.ssoFetchedAt = Date.now();
        runtime.credsRetryAfter = 0;
        runtime.credsGeneration++;
        runtime.credsPromise = null;
        const ssoT = getCookieValue('sso_t');
        if (ssoT && runtime.credsT && String(ssoT) !== runtime.credsT) {
            log('[SSO] 提示：clientId._t=' + runtime.credsT + ' 与 cookie sso_t=' + ssoT + ' 不一致，可能不是同一登录会话');
        }
        log('[SSO] cid/sc 已就绪（' + source + '）cid=' + runtime.cxcid.slice(0, 12) + '… sc=' + runtime.sc.slice(0, 6) + '…');
        reportStateToTop();
        if (IS_TOP && !uiState.collapsed) renderBody();
    }

    function ensureCredentials(force) {
        if (!force && runtime.credsReady && runtime.cxcid && runtime.sc) {
            return Promise.resolve(getRuntimeCreds());
        }
        if (!force && runtime.credsPromise) return runtime.credsPromise;
        const gen = ++runtime.credsGeneration;
        runtime.credsError = null;
        runtime.credsFetching = true;
        reportStateToTop();
        if (IS_TOP && !uiState.collapsed) renderBody();
        const p = Promise.resolve().then(function () {
            return ssoFetchClientId();
        }).then(function (clientId) {
            if (gen !== runtime.credsGeneration) return getRuntimeCreds();
            const creds = decryptClientId(clientId);
            applyRuntimeCredentials(clientId, creds, force ? '手动刷新' : 'SSO');
            return getRuntimeCreds();
        }).catch(function (err) {
            if (gen === runtime.credsGeneration) {
                runtime.credsFetching = false;
                runtime.credsError = err && err.message ? err.message : String(err);
                if (!runtime.cxcid || !runtime.sc) runtime.credsReady = false;
                runtime.credsPromise = null;
                log('[SSO] 获取 cid/sc 失败: ' + runtime.credsError);
                reportStateToTop();
                if (IS_TOP && !uiState.collapsed) renderBody();
            }
            throw err;
        });
        runtime.credsPromise = p;
        return p;
    }
    function tryCaptureClientIdFromText(text) {
        if (!text || typeof text !== 'string' || text.length > 2000000) return;
        if (text.indexOf('clientId') === -1) return;
        const parsed = parseJsonSafe(text);
        if (!parsed || typeof parsed !== 'object') return;
        const clientId = findClientIdInObject(parsed, 0);
        if (!clientId) return;
        try {
            const creds = decryptClientId(clientId);
            if (runtime.credsReady && runtime.cxcid && runtime.sc && (!creds._t || !runtime.credsT || String(creds._t) === runtime.credsT)) {
                return;
            }
            applyRuntimeCredentials(clientId, creds, '页面登录响应');
        } catch (e) {
            log('[SSO] 从页面响应解析 clientId 失败: ' + (e && e.message ? e.message : e));
        }
    }

    function isChaoxingHost() {
        const host = String(location.hostname || '').toLowerCase();
        return /(^|\.)chaoxing\.com$/.test(host) || /(^|\.)xuexi365\.com$/.test(host);
    }

    function preloadCredentials() {
        if (!isChaoxingHost()) return;
        if (!runtime.credsReady && !runtime.credsPromise) {
            ensureCredentials(false).catch(function () {});
        }
    }

    function maybeRefreshCredentialsForSession() {
        if (!isChaoxingHost()) return;
        const now = Date.now();
        if (runtime.credsPromise || now < runtime.credsRetryAfter) return;
        const ssoT = getCookieValue('sso_t');
        if (ssoT && runtime.credsT && String(ssoT) !== runtime.credsT) {
            log('[SSO] 检测到会话 sso_t 变化，重新获取 cid/sc');
            clearRuntimeCredentials();
            runtime.credsRetryAfter = now + 15000;
            ensureCredentials(true).catch(function () {});
        } else if (!runtime.credsReady || !runtime.cxcid || !runtime.sc) {
            runtime.credsRetryAfter = now + 15000;
            ensureCredentials(false).catch(function () {});
        }
    }

    function normalizeSignPayload(userInfo) {
        let payload = userInfo;
        if (typeof payload === 'string') payload = parseJsonSafe(payload);
        if (!payload || typeof payload !== 'object') return { data: null, typeFlag: '' };
        let data = payload.data;
        if (typeof data === 'string') data = parseJsonSafe(data);
        if (!data || typeof data !== 'object' || Array.isArray(data)) data = null;
        let typeFlag = '';
        if (payload.typeFlag !== null && payload.typeFlag !== undefined) {
            if (typeof payload.typeFlag === 'string') typeFlag = payload.typeFlag;
            else if (typeof payload.typeFlag === 'object') {
                try { typeFlag = JSON.stringify(payload.typeFlag); } catch (_) { typeFlag = String(payload.typeFlag); }
            } else {
                typeFlag = String(payload.typeFlag);
            }
        }
        return { data: data, typeFlag: typeFlag };
    }

    function computeSignToken(data, paramToken, cxtime, cxcid, sc) {
        const map = Object.create(null);
        Object.keys(data).forEach(function (k) {
            map[k] = plainString(data[k]);
        });
        map.paramToken = String(paramToken);
        map.cxtime = String(cxtime);
        map.cxcid = String(cxcid);
        const keys = sortedKeys(map);
        let plain = '';
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            plain += k + (map[k] == null ? '' : map[k]);
        }
        plain += String(sc);
        return md5(plain);
    }

    function makeSignResponse(userInfo) {
        const normalized = normalizeSignPayload(userInfo);
        if (!normalized.data) return Promise.reject(new Error('CLIENT_FORM_SIGN 缺少 data 对象'));
        try {
            assertFlatSignatureData(normalized.data);
        } catch (e) {
            return Promise.reject(e);
        }
        const ssoT = getCookieValue('sso_t');
        if (ssoT && runtime.credsT && String(ssoT) !== runtime.credsT) {
            log('[SSO] 签名前检测到会话 sso_t 变化，重新获取 cid/sc');
            clearRuntimeCredentials();
        }
        return ensureCredentials(false).then(function (creds) {
            if (!creds || !creds.cid || !creds.sc) throw new Error('cid/sc 未就绪');
            const paramToken = webRequestSign(normalized.data);
            const cxtime = String(Date.now());
            const cxcid = String(creds.cid);
            const signToken = computeSignToken(normalized.data, paramToken, cxtime, cxcid, creds.sc);
            runtime.lastParamToken = paramToken;
            runtime.lastSignToken = signToken;
            runtime.lastSignAt = Date.now();
            runtime.lastSignError = '';
            runtime.signCount++;
            log('[签名] 成功 #' + runtime.signCount + ' cid=' + cxcid.slice(0, 10) + '… signToken=' + signToken + ' paramToken=' + paramToken.slice(0, 16) + '…');
            reportStateToTop();
            if (IS_TOP && !uiState.collapsed) renderBody();
            return {
                success: true,
                result: 1,
                typeFlag: normalized.typeFlag,
                cxcid: cxcid,
                cxtime: cxtime,
                paramToken: paramToken,
                signToken: signToken,
                checkCount: 0,
                extraInfo: { code: '' }
            };
        });
    }

    function makeSimpleResponse(name) {
        const deviceId = runtime.deviceId || getOrCreateDeviceUniqueId();
        if (name === 'CLIENT_DEVICE_ID') return { deviceId: deviceId, imei: deviceId, success: true };
        if (name === 'CLIENT_CHECK_URL_TYPE') return { success: true, result: 0, type: 0 };
        if (name === 'CLIENT_LIMIT_KEYBOARD') return { result: 1, success: true };
        if (name === 'CLIENT_SCREEN_MONITOR_STATUS') return { result: 1, status: 1, success: true };
        return { success: true, result: 0 };
    }

    function emitBridgeResponse(bridge, name, response, attempt) {
        attempt = attempt || 0;
        if (attempt === 0) {
            console.log('[响应]', name, response);
            log('[响应] ' + name + ' result=' + (response && response.result != null ? response.result : 'ok'));
        }
        const targets = [];
        const candidates = [
            bridge,
            runtime.bridge,
            getJsBridgeCandidate(),
            PAGE_WIN.jsBridge
        ];
        for (let i = 0; i < candidates.length; i++) {
            const candidate = candidates[i];
            if (candidate && typeof candidate.trigger === 'function' && targets.indexOf(candidate) === -1) {
                targets.push(candidate);
            }
        }
        if (!targets.length) {
            if (attempt < 20) {
                setTimeout(function () { emitBridgeResponse(bridge, name, response, attempt + 1); }, 100);
            } else {
                log('[响应] 未找到 trigger，无法回调 ' + name);
            }
            return;
        }
        if (name === 'CLIENT_FORM_SIGN') {
            const primary = targets[0];
            let callbackDictKnown = false;
            try {
                callbackDictKnown = !!(primary && primary.callbackDict && typeof primary.callbackDict === 'object');
            } catch (_) {}
            if (callbackDictKnown && !bridgeHasCallback(primary, 'CLIENT_FORM_SIGN')) {
                ensureSignCallbackReady(primary);
                if (!bridgeHasCallback(primary, 'CLIENT_FORM_SIGN') && attempt < 20) {
                    setTimeout(function () { emitBridgeResponse(bridge, name, response, attempt + 1); }, 80);
                    return;
                }
            }
        }
        try {
            targets[0].trigger(name, response);
        } catch (e) {
            log('[响应] trigger 异常: ' + (e && e.message ? e.message : e));
            if (targets[1]) {
                try { targets[1].trigger(name, response); } catch (_) {}
            }
        }
    }

    function handleBridgeNotification(name, userInfo, bridge) {
        console.log('[发送]', name, userInfo);
        log('[发送] ' + name);
        const targetBridge = bridge || runtime.bridge || getJsBridgeCandidate() || (PAGE_WIN.jsBridge && typeof PAGE_WIN.jsBridge.trigger === 'function' ? PAGE_WIN.jsBridge : null);
        if (name === 'CLIENT_FORM_SIGN') {
            makeSignResponse(userInfo).then(function (response) {
                emitBridgeResponse(targetBridge, name, response);
            }).catch(function (err) {
                runtime.lastSignError = err && err.message ? err.message : String(err);
                runtime.lastSignAt = Date.now();
                log('[签名] 失败: ' + runtime.lastSignError);
                reportStateToTop();
                if (IS_TOP && !uiState.collapsed) renderBody();
                const normalized = normalizeSignPayload(userInfo);
                emitBridgeResponse(targetBridge, name, {
                    success: false,
                    typeFlag: normalized.typeFlag,
                    signToken: '',
                    checkCount: 0,
                    result: 2,
                    extraInfo: { code: '' }
                });
            });
            return;
        }
        setTimeout(function () {
            emitBridgeResponse(targetBridge, name, makeSimpleResponse(name));
        }, 100);
    }
    // ============================================================
    // 0. UA 伪装（学习通手机端 UA，服务端据此判断是否允许参加，参考 chaoxing_pc_ua）
    // ============================================================
    function buildSpoofUaParts() {
        const salt = 'ipL$TkeiEmfy1gTXb2XHrdLN0a@7c^vu';
        const model = 'Pixel 7';
        const uniqueId = getOrCreateDeviceUniqueId();
        const suffix = ' (device:' + model + ') Language/zh_CN com.chaoxing.mobile/ChaoXingStudy_3_7.0.6_android_phone_10997_343 (@Kalimdor)_' + uniqueId;
        const hash = md5('(schild:' + salt + ')' + suffix);
        const httpAgent = 'Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A.230805.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Mobile Safari/537.36';
        return {
            ua: httpAgent + ' (schild:' + hash + ')' + suffix,
            httpAgent: httpAgent,
            suffix: suffix,
            schild: hash,
            uniqueId: uniqueId,
            model: model
        };
    }

    function installUASpoof() {
        if (PAGE_WIN.__CX_UA_SPOOFED__) return;
        PAGE_WIN.__CX_UA_SPOOFED__ = true;
        const parts = buildSpoofUaParts();
        const ua = parts.ua;
        PAGE_WIN.__CX_SPOOF_UA__ = ua;
        PAGE_WIN.__CX_SPOOF_UA_PARTS__ = parts;
        PAGE_WIN.__CX_DEVICE_UNIQUE_ID__ = parts.uniqueId;
        const nav = PAGE_WIN.navigator;
        let navProto = null;
        try {
            navProto = (PAGE_WIN.Navigator && PAGE_WIN.Navigator.prototype)
                || (typeof Navigator !== 'undefined' ? Navigator.prototype : null);
        } catch (_) {}
        function def(target, prop, getter) {
            try { Object.defineProperty(target, prop, { get: getter, configurable: true }); return true; }
            catch (e) { return false; }
        }
        function defNav(prop, value) {
            def(nav, prop, function () { return value; });
            if (navProto) def(navProto, prop, function () { return value; });
        }
        defNav('userAgent', ua);
        defNav('appVersion', ua.replace(/^Mozilla\//, ''));
        defNav('platform', 'Linux armv8l');
        defNav('vendor', 'Google Inc.');
        defNav('maxTouchPoints', 5);
        def(nav, 'ua', function () { return ua; });
        try {
            const ud = nav.userAgentData;
            if (ud) {
                def(ud, 'mobile', function () { return true; });
                def(ud, 'platform', function () { return 'Android'; });
                def(ud, 'platforms', function () { return ['Android']; });
                def(ud, 'brands', function () { return [{ brand: 'Chromium', version: '120' }, { brand: 'Google Chrome', version: '120' }, { brand: 'Not_A Brand', version: '99' }]; });
                def(ud, 'fullVersionList', function () { return [{ brand: 'Chromium', version: '120.0.6099.230' }, { brand: 'Google Chrome', version: '120.0.6099.230' }, { brand: 'Not_A Brand', version: '99.0.0.0' }]; });
            }
        } catch (_) {}
        console.log('[学习通辅助] Android 7.0.6 schild UA 伪装已启用');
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
    function ensureCaptchaHook() {
        if (typeof runtime.captchaWrapper !== 'function') {
            runtime.captchaWrapper = function (data) {
                console.log('[验证码回调]', data);
                try { log('[验证码回调] ' + JSON.stringify(data)); } catch (_) {}
                if (data && data.result === true && data.extraData) {
                    try {
                        var extra = typeof data.extraData === 'string' ? JSON.parse(data.extraData) : data.extraData;
                        var validate = extra && extra.validate ? String(extra.validate) : '';
                        if (validate) {
                            runtime.captchaValidate = validate;
                            PAGE_WIN._captchaValidate = validate;
                            console.log('验证码通过，validate:', validate);
                            log('验证码通过，validate=' + validate);
                        }
                    } catch (e) {
                        log('验证码 extraData 解析失败: ' + e);
                    }
                }
                var original = runtime.captchaOriginal;
                if (typeof original === 'function' && original !== runtime.captchaWrapper) {
                    try { return original.apply(this, arguments); } catch (e) {
                        log('原验证码回调异常: ' + (e && e.message ? e.message : e));
                    }
                }
                return undefined;
            };
        }

        const wrapper = runtime.captchaWrapper;
        let current = undefined;
        try { current = PAGE_WIN.cx_captcha_function; } catch (_) {}
        if (typeof current === 'function' && current !== wrapper) {
            runtime.captchaOriginal = current;
        }

        let desc = null;
        try { desc = Object.getOwnPropertyDescriptor(PAGE_WIN, 'cx_captcha_function'); } catch (_) {}
        if (!desc || desc.get !== wrapper) {
            try {
                Object.defineProperty(PAGE_WIN, 'cx_captcha_function', {
                    configurable: true,
                    enumerable: true,
                    get: function () { return wrapper; },
                    set: function (val) {
                        if (typeof val === 'function' && val !== wrapper) {
                            runtime.captchaOriginal = val;
                        }
                    }
                });
            } catch (_) {
                try { PAGE_WIN.cx_captcha_function = wrapper; } catch (_) {}
            }
        }

        let hooked = false;
        try { hooked = PAGE_WIN.cx_captcha_function === wrapper; } catch (_) {}
        if (runtime.captchaHooked !== hooked) {
            runtime.captchaHooked = hooked;
            reportStateToTop();
            if (hooked) log('验证码回调 cx_captcha_function 已接管并持续保持');
        }
        return hooked;
    }

    function installCaptchaCallback() {
        ensureCaptchaHook();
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
        if (!bridge || (typeof bridge !== 'object' && typeof bridge !== 'function')) return;

        var currentTrigger = bridge.trigger;
        if (typeof currentTrigger === 'function' && currentTrigger !== bridge.__cxWrappedTrigger) {
            var origTrigger = currentTrigger;
            var wrappedTrigger = function (name, payload) {
                if (isExamOrTargetPage() && payload && typeof payload === 'object') {
                    if (name === 'CLIENT_LIMIT_KEYBOARD') {
                        payload = Object.assign({}, payload, { result: 1 });
                    }
                    if (name === 'CLIENT_SCREEN_MONITOR_STATUS') {
                        payload = Object.assign({}, payload, { result: 1, status: 1 });
                    }
                }
                return origTrigger.call(this, name, payload);
            };
            try {
                bridge.trigger = wrappedTrigger;
                if (bridge.trigger === wrappedTrigger) {
                    bridge.__cxWrappedTrigger = wrappedTrigger;
                    bridge.__cxOrigTrigger = origTrigger;
                }
            } catch (_) {}
        }

        var currentBind = bridge.bind;
        if (typeof currentBind === 'function' && currentBind !== bridge.__cxWrappedBind) {
            var origBind = currentBind;
            var wrappedBind = function (name) {
                var ret = origBind.apply(this, arguments);
                if (isExamOrTargetPage() && name === 'CLIENT_LIMIT_KEYBOARD') {
                    var self = this;
                    setTimeout(function () {
                        try {
                            if (self && typeof self.trigger === 'function') {
                                self.trigger('CLIENT_LIMIT_KEYBOARD', { result: 1 });
                            }
                        } catch (_) {}
                    }, 0);
                }
                return ret;
            };
            try {
                bridge.bind = wrappedBind;
                if (bridge.bind === wrappedBind) {
                    bridge.__cxWrappedBind = wrappedBind;
                }
            } catch (_) {}
        }
    }

    function installInputMethodBypass() {
        if (PAGE_WIN.__CX_INPUT_METHOD_BYPASS__) return;
        PAGE_WIN.__CX_INPUT_METHOD_BYPASS__ = true;
        runtime.inputMethodBypassed = true;
        reportStateToTop();
        log('输入法检测绕过模块已安装（仅考试页生效）');
    }

    // ============================================================
    // 4. JSBridge Hook（核心：postNotification -> trigger）
    // ============================================================
    function bridgeHasCallback(bridge, name) {
        try {
            const dict = bridge && bridge.callbackDict;
            const list = dict && dict[name];
            if (!list) return false;
            return typeof list.length === 'number' ? list.length > 0 : true;
        } catch (_) {
            return false;
        }
    }

    function deferBridgeReadyUntilDom(bridge) {
        if (!bridge) return;
        try {
            if (bridge.__cxReadyDomWaitInstalled === true) return;
            bridge.__cxReadyDomWaitInstalled = true;
        } catch (_) {}
        const retry = function () {
            try { bridge.__cxReadyDomWaitInstalled = false; } catch (_) {}
            hookJsBridgeInstance(bridge);
        };
        try { document.addEventListener('DOMContentLoaded', retry, { once: true }); } catch (_) {}
        try { PAGE_WIN.addEventListener('load', retry, { once: true }); } catch (_) {}
    }

    function invokeBridgeReadyWhenSafe(bridge) {
        if (!bridge) return false;
        let readyFn = null;
        try { readyFn = getPageBinding('_jsBridgeReady'); } catch (_) {}
        if (typeof readyFn !== 'function') return false;

        let loading = false;
        try { loading = document.readyState === 'loading'; } catch (_) { loading = true; }
        if (loading) {
            deferBridgeReadyUntilDom(bridge);
            return false;
        }

        const attempts = Number(bridge.__cxReadyAttempts) || 0;
        const lastAttemptAt = Number(bridge.__cxReadyLastAttemptAt) || 0;
        const now = Date.now();
        const minGap = attempts >= 3 ? 1000 : 300;
        if (attempts > 0 && now - lastAttemptAt < minGap) return false;
        try {
            bridge.__cxReadyAttempts = attempts + 1;
            bridge.__cxReadyLastAttemptAt = now;
        } catch (_) {}

        let origSetDevice = null;
        try { origSetDevice = bridge.__cxOrigSetDevice; } catch (_) {}
        try {
            if (typeof origSetDevice === 'function') {
                origSetDevice.call(bridge, 'android');
            } else if (typeof bridge.setDevice === 'function' && bridge.setDevice !== bridge.__cxSetDeviceWrapper) {
                bridge.setDevice('android');
            } else {
                try { bridge.device = 'android'; } catch (_) {}
                try { bridge.isReady = true; } catch (_) {}
                readyFn.call(PAGE_WIN);
            }
        } catch (_) {}
        try { bridge.device = 'android'; } catch (_) {}
        try { bridge.isReady = true; } catch (_) {}

        const signBound = bridgeHasCallback(bridge, 'CLIENT_FORM_SIGN');
        let callbackDictKnown = false;
        try {
            callbackDictKnown = !!(bridge.callbackDict && typeof bridge.callbackDict === 'object');
        } catch (_) {}
        if (signBound || !callbackDictKnown) {
            try { bridge.__cxReadyCallbackInvoked = true; } catch (_) {}
        } else if (typeof isExamPage === 'function' && isExamPage()) {
            if (attempts + 1 >= 4) {
                try { bridge.__cxReadyCallbackInvoked = true; } catch (_) {}
                log('_jsBridgeReady 已执行但未绑定 CLIENT_FORM_SIGN，将在首次签名请求时继续兜底');
            }
        } else {
            try { bridge.__cxReadyCallbackInvoked = true; } catch (_) {}
        }
        return signBound;
    }

    function ensureSignCallbackReady(bridge) {
        if (!bridge) return false;
        let callbackDictKnown = false;
        try {
            callbackDictKnown = !!(bridge.callbackDict && typeof bridge.callbackDict === 'object');
        } catch (_) {}
        if (!callbackDictKnown || bridgeHasCallback(bridge, 'CLIENT_FORM_SIGN')) return true;
        try {
            if (bridge.__cxSignFallbackTried === true) return false;
            bridge.__cxSignFallbackTried = true;
        } catch (_) {}
        try { invokeBridgeReadyWhenSafe(bridge); } catch (_) {}
        return bridgeHasCallback(bridge, 'CLIENT_FORM_SIGN');
    }

    function hookJsBridgeInstance(bridge) {
        if (!bridge || (typeof bridge !== 'object' && typeof bridge !== 'function')) return false;

        patchBridgeForInputMethod(bridge);

        let ourPost = null;
        try { ourPost = bridge.__cxExactPostHook; } catch (_) {}
        if (typeof ourPost !== 'function') {
            ourPost = function (name, userInfo) {
                handleBridgeNotification(name, userInfo, bridge);
            };
            ourPost.__cxExactHook = true;
            try { bridge.__cxExactPostHook = ourPost; } catch (_) {}
        }

        let postHooked = false;
        try { postHooked = bridge.postNotification === ourPost; } catch (_) {}
        if (!postHooked) {
            try {
                Object.defineProperty(bridge, 'postNotification', {
                    configurable: true,
                    enumerable: true,
                    get: function () { return ourPost; },
                    set: function () {}
                });
            } catch (_) {
                try { bridge.postNotification = ourPost; } catch (_) {}
            }
            try { postHooked = bridge.postNotification === ourPost; } catch (_) {}
        }

        if (!postHooked) {
            const proto = Object.getPrototypeOf(bridge);
            if (proto && proto !== Object.prototype) {
                let protoPost = null;
                try { protoPost = proto.postNotification; } catch (_) {}
                if (typeof protoPost === 'function' && protoPost.__cxBridgeProtoHook) {
                    try { postHooked = bridge.postNotification === protoPost; } catch (_) {}
                } else if (typeof protoPost === 'function') {
                    const protoHook = function (name, userInfo) {
                        handleBridgeNotification(name, userInfo, this);
                    };
                    protoHook.__cxBridgeProtoHook = true;
                    try {
                        Object.defineProperty(proto, 'postNotification', {
                            configurable: true,
                            writable: true,
                            value: protoHook
                        });
                        try { postHooked = bridge.postNotification === protoHook; } catch (_) {}
                    } catch (_) {}
                }
            }
        }

        if (!postHooked) {
            const now = Date.now();
            if (!runtime.lastBridgeErrorLogAt || now - runtime.lastBridgeErrorLogAt > 5000) {
                runtime.lastBridgeErrorLogAt = now;
                log('JSBridge postNotification Hook 尚未生效，将继续重试');
            }
        }

        try {
            let deviceOk = false;
            const desc = Object.getOwnPropertyDescriptor(bridge, 'device');
            if (desc && typeof desc.get === 'function') {
                try { deviceOk = desc.get.call(bridge) === 'android'; } catch (_) {}
            }
            if (!deviceOk) {
                Object.defineProperty(bridge, 'device', {
                    configurable: true,
                    enumerable: true,
                    get: function () { return 'android'; },
                    set: function () {}
                });
            }
        } catch (_) {
            try { bridge.device = 'android'; } catch (_) {}
        }

        try {
            const currentSetDevice = bridge.setDevice;
            if (typeof currentSetDevice === 'function' && currentSetDevice !== bridge.__cxSetDeviceWrapper) {
                const origSetDevice = currentSetDevice;
                const setDeviceWrapper = function () {
                    try { this.device = 'android'; } catch (_) {}
                    try { this.isReady = true; } catch (_) {}
                    if (bridge.__cxReadyCallbackInvoked === true) return undefined;
                    let loading = false;
                    try { loading = document.readyState === 'loading'; } catch (_) { loading = true; }
                    if (loading) {
                        deferBridgeReadyUntilDom(bridge);
                        return undefined;
                    }
                    return invokeBridgeReadyWhenSafe(bridge);
                };
                setDeviceWrapper.__cxOrig = origSetDevice;
                bridge.setDevice = setDeviceWrapper;
                if (bridge.setDevice === setDeviceWrapper) {
                    bridge.__cxSetDeviceWrapper = setDeviceWrapper;
                    bridge.__cxOrigSetDevice = origSetDevice;
                }
            }
            if (bridge.__cxReadyCallbackInvoked !== true) {
                invokeBridgeReadyWhenSafe(bridge);
            }
            try {
                if (!bridge.isReady) bridge.isReady = true;
            } catch (_) {}
        } catch (_) {}

        const changed = runtime.bridge !== bridge || runtime.jsvBridgeHooked !== postHooked || bridge.__cxExactHooked !== true;
        try { bridge.__cxExactHooked = true; } catch (_) {}
        try { bridge.__cxPostNotificationHooked = postHooked; } catch (_) {}
        runtime.bridge = bridge;
        runtime.jsvBridgeHooked = postHooked;
        if (changed) {
            reportStateToTop();
            if (IS_TOP && !uiState.collapsed) renderBody();
            log(postHooked
                ? 'JSBridge Hook 已稳定接管 (android, postNotification -> trigger)'
                : '已定位 jsBridge，但 postNotification 暂未接管完成');
        }
        return postHooked;
    }

    function androidBridgePostNotification(name, payload) {
        let parsedPayload = payload;
        if (typeof payload === 'string') {
            const parsed = parseJsonSafe(payload);
            if (parsed !== null) parsedPayload = parsed;
        }
        let target = runtime.bridge || getJsBridgeCandidate();
        if (!target) {
            try { target = PAGE_WIN.jsBridge; } catch (_) {}
        }
        handleBridgeNotification(name, parsedPayload, target);
    }

    function createAndroidJsBridgeShim() {
        return { postNotification: androidBridgePostNotification, __cxAndroidPostHooked: true };
    }

    function hookAndroidJsBridgeInstance(obj) {
        if (!obj || (typeof obj !== 'object' && typeof obj !== 'function')) return false;
        let ok = false;
        try { ok = obj.postNotification === androidBridgePostNotification; } catch (_) {}
        if (ok) {
            try { obj.__cxAndroidPostHooked = true; } catch (_) {}
            return true;
        }
        try {
            Object.defineProperty(obj, 'postNotification', {
                configurable: true,
                enumerable: true,
                get: function () { return androidBridgePostNotification; },
                set: function () {}
            });
        } catch (_) {
            try { obj.postNotification = androidBridgePostNotification; } catch (_) { return false; }
        }
        try { ok = obj.postNotification === androidBridgePostNotification; } catch (_) {}
        if (ok) {
            try { obj.__cxAndroidPostHooked = true; } catch (_) {}
        }
        return ok;
    }

    function ensureAndroidBridgeAccessor() {
        let currentAndroid = getAndroidBridgeCandidate();
        if (!currentAndroid || !hookAndroidJsBridgeInstance(currentAndroid)) {
            currentAndroid = runtime.androidBridge;
        }
        if (!currentAndroid || !hookAndroidJsBridgeInstance(currentAndroid)) {
            currentAndroid = createAndroidJsBridgeShim();
        }
        runtime.androidBridge = currentAndroid;

        let desc = null;
        try { desc = Object.getOwnPropertyDescriptor(PAGE_WIN, 'androidjsbridge'); } catch (_) {}
        if (!desc || typeof desc.get !== 'function' || !desc.get.__cxAndroidAccessor) {
            try {
                let held = currentAndroid;
                const getter = function () { return held; };
                getter.__cxAndroidAccessor = true;
                Object.defineProperty(PAGE_WIN, 'androidjsbridge', {
                    configurable: true,
                    enumerable: true,
                    get: getter,
                    set: function (val) {
                        if (val && (typeof val === 'object' || typeof val === 'function') && hookAndroidJsBridgeInstance(val)) {
                            held = val;
                        } else {
                            held = createAndroidJsBridgeShim();
                        }
                        runtime.androidBridge = held;
                    }
                });
            } catch (_) {}
        }
        return runtime.androidBridge;
    }

    function ensureJsBridgeWindowAccessor() {
        let desc = null;
        try { desc = Object.getOwnPropertyDescriptor(PAGE_WIN, 'jsBridge'); } catch (_) {}
        if (desc && typeof desc.get === 'function') return;
        let held = getJsBridgeCandidate();
        try {
            const getter = function () { return held; };
            getter.__cxBridgeAccessor = true;
            Object.defineProperty(PAGE_WIN, 'jsBridge', {
                configurable: true,
                enumerable: true,
                get: getter,
                set: function (val) {
                    held = val;
                    if (val && (typeof val === 'object' || typeof val === 'function')) {
                        hookJsBridgeInstance(val);
                    }
                }
            });
        } catch (_) {}
    }

    function ensureJsBridgeHooksNow() {
        ensureAndroidBridgeAccessor();
        ensureJsBridgeWindowAccessor();
        const bridge = getJsBridgeCandidate();
        if (bridge) hookJsBridgeInstance(bridge);
        const ab = getAndroidBridgeCandidate();
        if (ab) {
            if (hookAndroidJsBridgeInstance(ab)) {
                runtime.androidBridge = ab;
            } else {
                ensureAndroidBridgeAccessor();
            }
        }
        return !!(bridge && runtime.jsvBridgeHooked);
    }

    function installJsBridgeHookExact() {
        ensureJsBridgeHooksNow();
        if (PAGE_WIN.__CX_JSBRIDGE_EXACT_INSTALLED__) return;
        PAGE_WIN.__CX_JSBRIDGE_EXACT_INSTALLED__ = true;
        if (!PAGE_WIN.__CX_JSBRIDGE_FAST_POLL__) {
            PAGE_WIN.__CX_JSBRIDGE_FAST_POLL__ = true;
            let fastTicks = 0;
            const fastPoll = setInterval(function () {
                ensureJsBridgeHooksNow();
                fastTicks++;
                if (fastTicks >= 300) clearInterval(fastPoll);
            }, 100);
            setTimeout(ensureJsBridgeHooksNow, 0);
        }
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

    function getStartElementFromEvent(event) {
        let node = event && event.target;
        if (node && node.nodeType === 3) node = node.parentElement;
        if (!node || typeof node.closest !== 'function') return null;
        try { return node.closest('#start'); } catch (_) { return null; }
    }

    function invokePreEnter(startEl, event, preFn) {
        let pre = typeof preFn === 'function' ? preFn : getPageBinding('preEnter');
        if (typeof pre !== 'function') {
            const helper = getPageHelper();
            if (helper && typeof helper.invokePreEnter === 'function') {
                try {
                    if (helper.invokePreEnter(startEl || document.querySelector('#start'), event || null)) {
                        runtime.lastStartInvokeAt = Date.now();
                        setVersionBypassed('已拦截 #start，直接调用 preEnter()');
                        return true;
                    }
                } catch (_) {}
            }
            return false;
        }
        runtime.lastStartInvokeAt = Date.now();
        try { PAGE_WIN.__cxPageLastInvoke = runtime.lastStartInvokeAt; } catch (_) {}
        try {
            pre.apply(startEl || PAGE_WIN, [event]);
            setVersionBypassed('已拦截 #start，直接调用 preEnter()');
            return true;
        } catch (err) {
            log('调用 preEnter() 异常: ' + (err && err.message ? err.message : err));
            return false;
        }
    }

    function setVersionBypassed(logMessage) {
        const changed = !runtime.versionBypassed || runtime.versionWaiting;
        runtime.versionBypassed = true;
        runtime.versionWaiting = false;
        if (changed) {
            if (logMessage) log(logMessage);
            reportStateToTop();
            if (IS_TOP && !uiState.collapsed) renderBody();
        }
    }

    function handleStartGesture(event) {
        const startEl = getStartElementFromEvent(event);
        if (!startEl) return false;
        let pre = getPageBinding('preEnter');
        const helper = getPageHelper();
        if (typeof pre !== 'function' && helper && typeof helper.getPreEnter === 'function') {
            try { pre = helper.getPreEnter(); } catch (_) {}
        }
        if (typeof pre !== 'function') return false;
        try { event.preventDefault(); } catch (_) {}
        try { event.stopPropagation(); } catch (_) {}
        try { if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation(); } catch (_) {}
        const now = Date.now();
        let pageLast = 0;
        try { pageLast = Number(PAGE_WIN.__cxPageLastInvoke) || 0; } catch (_) {}
        if (now - Math.max(runtime.lastStartInvokeAt, pageLast) < 500) return true;
        invokePreEnter(startEl, event, pre);
        return true;
    }

    function installStartCapture() {
        if (runtime.versionHookInstalled) return;
        runtime.versionHookInstalled = true;
        const handler = function (event) { handleStartGesture(event); };
        ['click', 'tap'].forEach(function (type) {
            try { PAGE_WIN.addEventListener(type, handler, true); } catch (_) {}
            try { document.addEventListener(type, handler, true); } catch (_) {}
        });
    }

    function bindJQueryStartFallback(startEl) {
        if (!startEl) return false;
        if (getPageHelper()) return false;
        const jq = getPageJQuery();
        if (!jq) return false;
        try {
            const $start = jq(startEl);
            if (!$start || !$start.length) return false;
            let jqHandler = runtime.jqStartHandler;
            if (typeof jqHandler !== 'function') {
                jqHandler = function (event) {
                    const actual = event && event.originalEvent ? event.originalEvent : event;
                    const pre = getPageBinding('preEnter');
                    const now = Date.now();
                    let pageLast = 0;
                    try { pageLast = Number(PAGE_WIN.__cxPageLastInvoke) || 0; } catch (_) {}
                    if (typeof pre === 'function' && now - Math.max(runtime.lastStartInvokeAt, pageLast) >= 500) {
                        invokePreEnter(startEl, actual, pre);
                    }
                    try { event.preventDefault(); } catch (_) {}
                    try { event.stopPropagation(); } catch (_) {}
                    return false;
                };
                runtime.jqStartHandler = jqHandler;
            }
            let onlyOurs = false;
            try {
                const data = jq._data ? jq._data(startEl, 'events') : null;
                const tapList = data && data.tap ? data.tap : [];
                const clickList = data && data.click ? data.click : [];
                onlyOurs = tapList.length === 1 && clickList.length === 1 &&
                    tapList[0] && tapList[0].handler === jqHandler &&
                    clickList[0] && clickList[0].handler === jqHandler;
            } catch (_) {}
            if (!onlyOurs) {
                $start.off('tap').off('click');
                $start.on('tap', jqHandler).on('click', jqHandler);
            }
            return true;
        } catch (_) {
            return false;
        }
    }

    function ensureConfirmEnterPopWrapper() {
        const helper = getPageHelper();
        if (helper) {
            if (typeof helper.sync === 'function') {
                try { helper.sync(); } catch (_) {}
            }
            let helperWrapper = null;
            if (typeof helper.getConfirmWrapper === 'function') {
                try { helperWrapper = helper.getConfirmWrapper(); } catch (_) {}
            }
            if (typeof helperWrapper === 'function') {
                runtime.confirmWrapper = helperWrapper;
                return helperWrapper;
            }
        }
        let wrapper = runtime.confirmWrapper;
        if (typeof wrapper !== 'function') {
            wrapper = function () {
                const pre = getPageBinding('preEnter');
                if (typeof pre === 'function') return pre.apply(PAGE_WIN, arguments);
                const original = runtime.confirmOriginal;
                if (typeof original === 'function' && original !== wrapper) {
                    return original.apply(this, arguments);
                }
                return undefined;
            };
            runtime.confirmWrapper = wrapper;
        }
        let current = undefined;
        try { current = PAGE_WIN.confirmEnterPop; } catch (_) {}
        if (typeof current === 'function' && current !== wrapper) {
            runtime.confirmOriginal = current;
        }
        if (current === wrapper) return wrapper;
        try { PAGE_WIN.confirmEnterPop = wrapper; } catch (_) {}
        let applied = false;
        try { applied = PAGE_WIN.confirmEnterPop === wrapper; } catch (_) {}
        if (!applied) {
            try {
                Object.defineProperty(PAGE_WIN, 'confirmEnterPop', {
                    configurable: true,
                    enumerable: true,
                    get: function () { return wrapper; },
                    set: function (val) {
                        if (typeof val === 'function' && val !== wrapper) {
                            runtime.confirmOriginal = val;
                        }
                    }
                });
            } catch (_) {}
        }
        return wrapper;
    }

    function ensureVersionBypassHooked() {
        let helper = getPageHelper();
        if (!helper) {
            injectPageContextHelper();
            helper = getPageHelper();
        }
        installStartCapture();
        if (helper && typeof helper.sync === 'function') {
            try { helper.sync(); } catch (_) {}
        }
        ensureConfirmEnterPopWrapper();
        let pre = getPageBinding('preEnter');
        if (typeof pre !== 'function' && helper && typeof helper.getPreEnter === 'function') {
            try { pre = helper.getPreEnter(); } catch (_) {}
        }
        if (typeof pre !== 'function') {
            runtime.versionBypassed = false;
            runtime.versionWaiting = true;
            return false;
        }
        const startEl = document.querySelector('#start');
        if (startEl) {
            sanitizeAriaHidden(startEl);
            bindJQueryStartFallback(startEl);
        }
        const ready = !!startEl;
        if (ready) {
            setVersionBypassed('入口页 Hook 已就绪（#start -> preEnter，APP 版本检测已绕过）');
        }
        return ready;
    }

    function applyVersionBypassExact() {
        return ensureVersionBypassHooked();
    }

    function bypassAppVersionCheck(force) {
        const ok = applyVersionBypassExact();
        if (!ok) {
            runtime.versionWaiting = true;
            if (force) log('等待 preEnter / #start 就绪（持续检测中）...');
        }
        return ok;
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

        if (!out.courseId) {
            const courseId = getPageBinding('courseId');
            if (courseId) out.courseId = courseId;
        }
        if (!out.classId) {
            const classId = getPageBinding('classId');
            if (classId) out.classId = classId;
        }
        if (!out.taskrefId) {
            const taskrefId = getPageBinding('taskrefId') || getPageBinding('taskRefId') || getPageBinding('taskrefid');
            if (taskrefId) out.taskrefId = taskrefId;
        }
        if (!out.taskrefId) {
            const testRelationInfo = getPageBinding('TestRelationInfo');
            if (testRelationInfo && typeof testRelationInfo === 'object') {
                const keys = Object.keys(testRelationInfo);
                if (keys.length > 0) out.taskrefId = keys[0];
            }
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
                            tryCaptureClientIdFromText(text);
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
                    tryCaptureClientIdFromText(text);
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
        const firstApply = !runtime.proctoringBypassed;
        const editors = getPageBinding('editors');
        if (editors && editors.length) {
            editors.forEach(e => {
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
        const noops = runtime.proctorNoops || (runtime.proctorNoops = {});
        ['exitCountAndExitTip', 'switchScreenLog', 'switchScreenSuspendedWindowLog',
            'screenMonitorLog', 'screenMonitorStopLog', 'clientSnapShotLog', 'snapshotMonitorLog']
            .forEach(fn => {
                let current = undefined;
                try { current = PAGE_WIN[fn]; } catch (_) {}
                if (current === noops[fn]) return;
                if (typeof current !== 'function') return;
                if (!noops[fn]) noops[fn] = function () {};
                try { PAGE_WIN[fn] = noops[fn]; } catch (_) {}
                if (PAGE_WIN[fn] === noops[fn] && firstApply) log(`已禁用函数：${fn}`);
            });
        const bridge = runtime.bridge || getJsBridgeCandidate();
        if (bridge && typeof bridge.unbind === 'function') {
            try {
                bridge.unbind('CLIENT_WEB_LIFECYCLE');
                bridge.unbind('CLIENT_SCREEN_MONITOR');
            } catch (_) {}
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
        }
        try { PAGE_WIN.onbeforeunload = null; } catch (_) {}
        runtime.proctoringBypassed = true;
        runtime.proctorWaiting = false;
        if (firstApply) {
            log('防监控绕过已启用（切题/重渲染后自动重应用）');
            reportStateToTop();
            if (IS_TOP && !uiState.collapsed) renderBody();
        }
        return true;
    }

    function bypassProctoring(force) {
        if (!isExamPage() && !force) { runtime.proctorWaiting = true; log('当前不在答题页，已进入待命状态'); return false; }
        return applyProctoringBypassNow();
    }

    function watchExamPage() { if (isExamPage()) applyProctoringBypassNow(); }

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
            .about-text { font-size: 12px; line-height: 1.7; color: #bcbcc5; }
            .about-text code { color: #8cc4ff; font-family: monospace; font-size: 11px; }
            .about-text .warn { color: #ffcc80; }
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
                <span class="title">⚙ 考试辅助 v4.4</span>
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
            const credsBadge = runtime.credsFetching
                ? '<span class="badge no">获取中</span>'
                : runtime.credsReady
                    ? '<span class="badge ok">已就绪</span>'
                    : '<span class="badge no">未就绪</span>';
            const cidFull = runtime.cxcid ? String(runtime.cxcid) : '';
            const scFull = runtime.sc ? String(runtime.sc) : '';
            const cidShort = cidFull ? cidFull.slice(0, 12) + '…' : '—';
            const scShort = scFull ? scFull.slice(0, 10) + '…' : '—';
            const paramTokenFull = runtime.lastParamToken ? String(runtime.lastParamToken) : '';
            const paramTokenShort = paramTokenFull ? paramTokenFull.slice(0, 24) + '…' : '—';
            const signTokenFull = runtime.lastSignToken ? String(runtime.lastSignToken) : '';
            const ua = runtime.spoofUa ? String(runtime.spoofUa) : '';
            const lastSignSummary = runtime.lastSignAt
                ? (runtime.lastSignError ? '失败' : '成功') + ' · ' + new Date(runtime.lastSignAt).toLocaleTimeString()
                : '—';
            const credsErrorRow = runtime.credsError
                ? '<div class="param-row"><span class="param-key">SSO 错误</span><span class="param-val" style="color:#ff8a8a;">' + escapeHtml(runtime.credsError) + '</span></div>'
                : '';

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
                <div class="section-title" style="margin-top:14px;">进考签名 (cid/sc)</div>
                <div class="param-row"><span class="param-key">状态</span><span class="param-val">${credsBadge}</span></div>
                <div class="param-row"><span class="param-key">cxcid</span><span class="param-val" title="${escapeHtml(cidFull)}">${escapeHtml(cidShort)}</span></div>
                <div class="param-row"><span class="param-key">sc</span><span class="param-val" title="${escapeHtml(scFull)}">${escapeHtml(scShort)}</span></div>
                <div class="param-row"><span class="param-key">签名次数</span><span class="param-val">${runtime.signCount || 0}</span></div>
                <div class="param-row"><span class="param-key">最近签名</span><span class="param-val">${escapeHtml(lastSignSummary)}</span></div>
                <div class="param-row"><span class="param-key">最近 paramToken</span><span class="param-val" title="${escapeHtml(paramTokenFull)}">${escapeHtml(paramTokenShort)}</span></div>
                <div class="param-row"><span class="param-key">最近 signToken</span><span class="param-val">${escapeHtml(signTokenFull || '—')}</span></div>
                ${credsErrorRow}
                <div class="section-title" style="margin-top:14px;">伪装 UA（HTTP 请求头需另行同步）</div>
                <div class="url-box" id="ua-box">${escapeHtml(ua || '—')}</div>
                <div class="btn-row">
                    <button class="btn" id="btn-copy-ua">📋 复制伪装 UA</button>
                </div>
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

            body.querySelector('#btn-copy-ua')?.addEventListener('click', async () => {
                const ua = runtime.spoofUa || '';
                const ok = ua ? await copyText(ua) : false;
                const btn = body.querySelector('#btn-copy-ua');
                if (btn) {
                    const oldText = btn.textContent;
                    btn.textContent = ok ? '✅ 伪装 UA 已复制' : '⚠ 复制失败';
                    setTimeout(() => { if (btn && btn.isConnected) btn.textContent = oldText; }, 1800);
                }
            });

        } else if (tab === 'actions') {
            const credsBadge = runtime.credsFetching
                ? '<span class="badge no">获取中</span>'
                : runtime.credsReady
                    ? '<span class="badge ok">已就绪</span>'
                    : '<span class="badge no">未就绪</span>';
            const lastSignSummary = runtime.lastSignAt
                ? (runtime.lastSignError ? '失败' : '成功') + ' · ' + new Date(runtime.lastSignAt).toLocaleTimeString()
                : '—';
            const credsErrorRow = runtime.credsError
                ? '<div class="param-row"><span class="param-key">SSO 错误</span><span class="param-val" style="color:#ff8a8a;">' + escapeHtml(runtime.credsError) + '</span></div>'
                : '';
            const signErrorRow = runtime.lastSignError
                ? '<div class="param-row"><span class="param-key">签名错误</span><span class="param-val" style="color:#ff8a8a;">' + escapeHtml(runtime.lastSignError) + '</span></div>'
                : '';
            body.innerHTML = `
                <div class="section-title">快捷操作</div>
                <div class="btn-row">
                    <button class="btn primary" id="btn-hook">${runtime.jsvBridgeHooked ? '✅ JSBridge 已 Hook' : 'Hook JSBridge'}</button>
                    <button class="btn primary" id="btn-version">${runtime.versionBypassed ? '✅ 版本检测已绕过' : (runtime.versionWaiting ? '⏳ 等待 preEnter...' : '绕过版本检测')}</button>
                </div>
                <div class="btn-row">
                    <button class="btn" id="btn-proctor">${runtime.proctoringBypassed ? '✅ 防监控已启用' : (runtime.proctorWaiting ? '⏳ 等待进入答题页...' : '启用防监控绕过')}</button>
                </div>
                <div class="btn-row">
                    <button class="btn" id="btn-creds">${runtime.credsFetching ? '⏳ 正在获取 cid/sc' : '🔄 重新获取 cid/sc'}</button>
                </div>
                <div class="section-title" style="margin-top:14px;">状态</div>
                <div class="param-row"><span class="param-key">进考签名 (cid/sc)</span><span class="param-val">${credsBadge}</span></div>
                <div class="param-row"><span class="param-key">签名次数</span><span class="param-val">${runtime.signCount || 0}</span></div>
                <div class="param-row"><span class="param-key">最近签名</span><span class="param-val">${escapeHtml(lastSignSummary)}</span></div>
                ${credsErrorRow}
                ${signErrorRow}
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
            body.querySelector('#btn-creds')?.addEventListener('click', () => {
                ensureCredentials(true).catch(() => {});
                renderBody();
            });

        } else {
            body.innerHTML = `
                <div class="about-text">
                    <strong>学习通考试辅助 v4.4</strong><br>
                    • <strong>真实端侧签名</strong>：内置 APK 私钥，按 RSA-1024/SHA-256 生成 <code>paramToken</code>，并用当前会话 <code>cid/sc</code> 计算 <code>signToken</code>；<br>
                    • <strong>SSO 凭据</strong>：按当前登录会话换取 <code>cid/sc</code>，检测到会话变化后自动重取；<br>
                    • <strong>Android 7.0.6 UA</strong>：使用 <code>10997/343</code>、<code>@Kalimdor</code> 与 <code>schild</code> 算法生成伪装 UA；<br>
                    • JSBridge 强制为 Android，同时包裹 <code>androidjsbridge.postNotification</code>，并整合版本绕过、输入法绕过、防监控、反调试与验证码回调；<br>
                    • 自动抓取参数生成手机端 <code>task-exam</code> 网址。<br><br>
                    <span class="warn">注意：</span>页面脚本只能修改 <code>navigator.userAgent</code>，无法修改真实 HTTP 请求头。请从「参数」页复制伪装 UA，填到 Header Editor / ModHeader 的 <code>User-Agent</code>，并添加 <code>X-Requested-With: com.chaoxing.mobile</code>。若仍提示访问异常，请确认 <code>cid/sc</code> 与当前 cookie 登录会话同源。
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

    function maintainPageHooks() {
        if (!getPageHelper()) injectPageContextHelper();
        ensureCaptchaHook();
        ensureJsBridgeHooksNow();
        ensureVersionBypassHooked();
        if (isExamPage()) applyProctoringBypassNow();
    }

    function boot() {
        if (IS_TOP) preloadCredentials();
        getExamParams(false);

        if (IS_TOP) {
            createUI();
            log('UI 已创建，参数已获取');
        }

        bypassAppVersionCheck(false);

        maintainPageHooks();
        setInterval(maintainPageHooks, 500);

        let scanCount = 0;
        const scanTimer = setInterval(() => {
            getExamParams(true);
            maybeRefreshCredentialsForSession();
            scanCount++;
            if (IS_TOP && !uiState.collapsed) renderBody();
            if (scanCount >= 15) clearInterval(scanTimer);
        }, 1000);
        setInterval(maybeRefreshCredentialsForSession, 5000);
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
    let refreshScheduled = false;
    function schedulePageRefresh() {
        if (refreshScheduled) return;
        refreshScheduled = true;
        setTimeout(function () {
            refreshScheduled = false;
            maintainPageHooks();
            if (location.href !== lastUrl) {
                lastUrl = location.href;
                getExamParams(true);
                maybeRefreshCredentialsForSession();
                if (IS_TOP && !uiState.collapsed) renderBody();
            }
        }, 120);
    }
    new MutationObserver(schedulePageRefresh).observe(document, { subtree: true, childList: true });
    ['popstate', 'hashchange'].forEach(function (evt) {
        try { PAGE_WIN.addEventListener(evt, schedulePageRefresh, true); } catch (_) {}
        try { window.addEventListener(evt, schedulePageRefresh, true); } catch (_) {}
    });
})();
