(function () {
  if (!window.CadenceLeads || !CadenceLeads.ajax) {
    return;
  }

  var sent = {};
  var pending = null;

  function hint(el) {
    var parts = [el.name, el.id, el.type, el.placeholder, el.getAttribute("autocomplete"), el.getAttribute("aria-label")];
    if (el.id) {
      var safeId = window.CSS && CSS.escape ? CSS.escape(el.id) : el.id.replace(/"/g, "");
      var lab = document.querySelector('label[for="' + safeId + '"]');
      if (lab) {
        parts.push(lab.textContent);
      }
    }
    var wrap = el.closest("label");
    if (wrap) {
      parts.push(wrap.textContent);
    }
    return (parts.join(" ") || "").toLowerCase();
  }

  function skipForm(form) {
    if (!form || form.tagName !== "FORM") {
      return true;
    }
    if (form.classList.contains("cadence-leads-form") || form.getAttribute("data-cadence-skip") === "1") {
      return true;
    }
    if (form.querySelector('input[type="password"]')) {
      return true;
    }
    if (form.querySelector("[name=comment_post_ID], [name=comment]")) {
      return true;
    }
    if (form.getAttribute("role") === "search" || (form.querySelector('input[name="s"]') && form.querySelectorAll("input, textarea, select").length < 4)) {
      return true;
    }
    if (form.querySelector("[name=add-to-cart], [name^=card], [name*=card-number], [name=cvc], [name=cvv], .woocommerce-checkout")) {
      return true;
    }
    var action = (form.getAttribute("action") || "").toLowerCase();
    if (/wp-login\.php|wp-comments-post\.php|lostpassword/.test(action)) {
      return true;
    }
    return false;
  }

  function readFields(form) {
    var lead = { name: "", email: "", phone: "", message: "" };
    var nodes = form.querySelectorAll("input, textarea, select");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var type = (el.type || "").toLowerCase();
      if (type === "password" || type === "hidden" || type === "submit" || type === "button" || type === "file" || type === "checkbox" || type === "radio" || type === "reset") {
        continue;
      }
      var val = (el.value || "").trim();
      if (!val) {
        continue;
      }
      var h = hint(el);
      var nameAttr = (el.name || "").toLowerCase();
      if (/email|e-mail/.test(h) || type === "email" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
        if (!lead.email) {
          lead.email = val;
        }
        continue;
      }
      if (type === "tel" || /phone|mobile|whatsapp|\btel\b/.test(h)) {
        if (!lead.phone) {
          lead.phone = val;
        }
        continue;
      }
      if (el.tagName === "TEXTAREA" || /message|comment|enquiry|inquiry|textarea|your-message/.test(h) || /^text-\d+$/.test(nameAttr)) {
        if (!lead.message) {
          lead.message = val;
        }
        continue;
      }
      if (/(full.?name|your-name|first.?name|\bname\b)/.test(h) && !/user.?name|file.?name|username/.test(h)) {
        if (!lead.name) {
          lead.name = val;
        }
      }
    }
    if (!lead.name && !lead.email && !lead.phone) {
      return null;
    }
    return lead;
  }

  function isAjaxForm(form) {
    return (
      form.classList.contains("forminator_ajax") ||
      form.classList.contains("wpcf7-form") ||
      form.classList.contains("elementor-form") ||
      form.classList.contains("wpforms-ajax-form") ||
      form.classList.contains("frm-ajax-submit") ||
      form.getAttribute("data-ajax") === "true" ||
      /admin-ajax\.php/.test(form.getAttribute("action") || "")
    );
  }

  function isFormEndpoint(url) {
    url = (url || "").toLowerCase();
    if (url.indexOf("cadence_leads_capture") !== -1) {
      return false;
    }
    return /admin-ajax\.php|\/wp-json\/|forminator|wpforms|elementor|fluentform|contact-form|ninja-forms|formidable/.test(url);
  }

  function looksSuccessful(text, status) {
    if (status && (status < 200 || status >= 300)) {
      return false;
    }
    if (!text) {
      return true;
    }
    try {
      var r = JSON.parse(text);
      if (r === false || r.success === false) {
        return false;
      }
      if (r.status === "mail_failed" || r.status === "validation_failed" || r.status === "spam" || r.status === "aborted") {
        return false;
      }
      if (r.success === true || r.status === "mail_sent" || r.status === "success") {
        return true;
      }
      if (r.data && r.data.success === false) {
        return false;
      }
    } catch (e) {
      if (/error|invalid|failed/i.test(text) && !/success|thank/i.test(text)) {
        return false;
      }
    }
    return true;
  }

  function postLead(lead) {
    if (!lead) {
      return;
    }
    var key = (lead.email || "") + "|" + (lead.phone || "") + "|" + (lead.name || "");
    if (!key.replace(/\|/g, "") || sent[key]) {
      return;
    }
    sent[key] = true;
    var body = new FormData();
    body.append("action", "cadence_leads_capture");
    body.append("nonce", CadenceLeads.nonce);
    body.append("name", lead.name || "");
    body.append("email", lead.email || "");
    body.append("phone", lead.phone || "");
    body.append("message", lead.message || "");
    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(CadenceLeads.ajax, body);
        return;
      }
    } catch (e) {}
    if (window.fetch) {
      fetch(CadenceLeads.ajax, { method: "POST", body: body, credentials: "same-origin", keepalive: true });
    }
  }

  function flushPending() {
    if (!pending || Date.now() - pending.at > 20000) {
      pending = null;
      return;
    }
    var lead = pending.lead;
    pending = null;
    postLead(lead);
  }

  document.addEventListener(
    "submit",
    function (e) {
      var form = e.target;
      if (skipForm(form) || (form.checkValidity && !form.checkValidity())) {
        return;
      }
      var lead = readFields(form);
      if (!lead) {
        return;
      }
      if (isAjaxForm(form)) {
        pending = { lead: lead, at: Date.now() };
        return;
      }
      postLead(lead);
    },
    true
  );

  function onCustomSuccess() {
    flushPending();
  }

  document.addEventListener("forminator:form:submit:success", onCustomSuccess);
  document.addEventListener("wpcf7mailsent", onCustomSuccess);

  if (window.jQuery) {
    jQuery(document).on("forminator:form:submit:success wpcf7mailsent", onCustomSuccess);
    jQuery(document).ajaxComplete(function (_ev, xhr, settings) {
      if (!pending) {
        return;
      }
      var url = (settings && settings.url) || "";
      var data = (settings && settings.data) || "";
      if (String(data).indexOf("cadence_leads_capture") !== -1) {
        return;
      }
      if (!isFormEndpoint(url) && url !== "") {
        return;
      }
      var text = xhr && xhr.responseText ? xhr.responseText : "";
      var status = xhr ? xhr.status : 200;
      if (looksSuccessful(text, status)) {
        flushPending();
      } else {
        pending = null;
      }
    });
  }

  if (window.XMLHttpRequest) {
    var origOpen = XMLHttpRequest.prototype.open;
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      this._cadenceUrl = url ? String(url) : "";
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function (body) {
      var xhr = this;
      if (typeof body === "string" && body.indexOf("cadence_leads_capture") !== -1) {
        return origSend.apply(this, arguments);
      }
      xhr.addEventListener("load", function () {
        if (!pending || !isFormEndpoint(xhr._cadenceUrl)) {
          return;
        }
        if (looksSuccessful(xhr.responseText, xhr.status)) {
          flushPending();
        } else {
          pending = null;
        }
      });
      return origSend.apply(this, arguments);
    };
  }

  if (window.fetch) {
    var origFetch = window.fetch;
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : input && input.url ? input.url : "";
      return origFetch.apply(this, arguments).then(function (res) {
        if (pending && isFormEndpoint(url) && res && res.ok) {
          var clone = res.clone();
          clone
            .text()
            .then(function (text) {
              if (looksSuccessful(text, res.status)) {
                flushPending();
              }
            })
            .catch(function () {});
        }
        return res;
      });
    };
  }
})();
