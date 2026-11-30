// INTERNAL REFERENCE ONLY. Never deploy.
// The source pages' own scripts are stripped from every component. This file re-creates the
// interactions in plain JavaScript so each extracted piece can be clicked and studied offline.
// It is our own code, written from watching the live pages; it is the spec for our versions.
(function () {
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  // Find the hashed CSS module class that starts with a given stem, for example "FaqsBlock_active__".
  // State classes as they appear in the source CSS. Looked up in the page first, then in this list.
  var STATE = ['FaqsBlock_active__3yVIa', 'FeatureDrawerBlock_active__qzuzX', 'TabbedContentBlock_active__TW1AC',
    'TabbedContentBlock_tab_panel_visible__3TtMx', 'FeatureSliderTimelineBlock_active__dqnv9',
    'FeatureSliderTimelineBlock_semi_active__p8QaF', 'FeatureSliderTimelineBlock_disabled__xZMay',
    'FeatureSliderBlock_disabled___eVfB', 'AddonsSliderBlock_disabled__M6g4l', 'PricingPlansBlock_active__oerVZ'];
  function hashed(stem) {
    var el = document.querySelector('[class*="' + stem + '"]');
    if (el) {
      var parts = el.getAttribute('class').split(/\s+/);
      for (var k = 0; k < parts.length; k++) if (parts[k].indexOf(stem) === 0) return parts[k];
    }
    for (var i = 0; i < STATE.length; i++) if (STATE[i].indexOf(stem) === 0) return STATE[i];
    return '';
  }
  function block(el) { var m = (el.className.baseVal === undefined ? el.className : '').match(/([A-Za-z]+)_[a-z0-9_-]+__/); return m ? m[1] : ''; }

  // 1. Accordions (Guesty FAQ, Guesty "Why choose" drawer). One open at a time for the drawer.
  $$('[class*="FaqsBlock_question_wrapper"], [class*="FeatureDrawerBlock_title_wrapper"]').forEach(function (head) {
    var item = head.parentElement, b = block(head), active = hashed(b + '_active__');
    if (!active) return;
    head.style.cursor = 'pointer';
    // The source sets max-height inline: 0 when closed, the content height when open.
    function body(it) { return it.querySelector('[class*="_answer_wrapper"], [class*="_desc__"]'); }
    function set(it, on) { it.classList.toggle(active, on); var bd = body(it); if (bd) bd.style.maxHeight = on ? bd.scrollHeight + 'px' : '0px'; }
    head.addEventListener('click', function () {
      var open = item.classList.contains(active);
      if (b === 'FeatureDrawerBlock') {
        if (open) return;
        $$('[class*="FeatureDrawerBlock_item__"]', item.parentElement).forEach(function (x) { set(x, x === item); });
        // Right-hand media: swap in the picture that belongs to the open row.
        var sect = item.closest('section'), big = sect.querySelector('[class*="FeatureDrawerBlock_media_wrapper"] img'), mine = item.querySelector('img');
        if (big && mine) {
          big.style.transition = 'opacity .26s'; big.style.opacity = 0;
          setTimeout(function () { big.removeAttribute('srcset'); big.src = mine.currentSrc || mine.src; big.style.opacity = 1; }, 260);
        }
      } else {
        set(item, !open);
      }
    });
  });

  // 2. Tabs with auto advance (Guesty "Core features").
  $$('[class*="TabbedContentBlock_tabbed_content_block"]').forEach(function (sect) {
    var tabs = $$('[role="tab"]', sect), active = hashed('TabbedContentBlock_active__'), vis = hashed('TabbedContentBlock_tab_panel_visible__');
    var timer, hover = false;
    function show(i) {
      tabs.forEach(function (t, k) {
        t.classList.toggle(active, k === i); t.setAttribute('aria-selected', k === i);
        var p = sect.querySelector('#' + t.getAttribute('aria-controls'));
        if (p) { p.classList.toggle(vis, k === i); p.setAttribute('aria-hidden', k !== i); }
      });
    }
    function cur() { return Math.max(0, tabs.findIndex(function (t) { return t.classList.contains(active); })); }
    function arm() { clearInterval(timer); timer = setInterval(function () { if (!hover) show((cur() + 1) % tabs.length); }, 5000); }
    tabs.forEach(function (t, i) { t.addEventListener('click', function () { show(i); arm(); }); });
    sect.addEventListener('mouseenter', function () { hover = true; });
    sect.addEventListener('mouseleave', function () { hover = false; });
    arm();
  });

  // 3. Arrow sliders (Guesty feature slider, timeline slider, add-ons, reviews).
  $$('[class*="_arrows__"]').forEach(function (arrows) {
    var sect = arrows.closest('section'); if (!sect) return;
    var track = sect.querySelector('[class*="_items_container"], [class*="_addons_container"], [class*="_cards_container"]');
    var btns = $$('[class*="_arrow_wrapper"], [class*="_arrow__"]', arrows); if (!track || btns.length < 2) return;
    var b = block(arrows), disabled = hashed(b + '_disabled__'), pos = 0;
    var items = Array.prototype.slice.call(track.children);
    function step() { return items.length > 1 ? items[1].getBoundingClientRect().left - items[0].getBoundingClientRect().left : track.clientWidth; }
    function max() { return Math.max(0, track.scrollWidth - track.parentElement.clientWidth); }
    function go(dir) {
      pos = Math.min(max(), Math.max(0, pos + dir * step()));
      track.style.transition = 'transform 0.3s ease-in-out'; track.style.transform = 'translate3d(' + -pos + 'px,0,0)';
      if (disabled) { btns[0].classList.toggle(disabled, pos <= 0); btns[1].classList.toggle(disabled, pos >= max() - 1); }
      // Timeline slider: light up the stage that matches the first visible card.
      var tl = $$('[class*="_timeline_item__"]', sect), act = hashed(b + '_active__');
      var semi = hashed(b + '_semi_active__'), idx = Math.round(pos / step());
      tl.forEach(function (t, i) { if (semi) t.classList.toggle(semi, i === idx); if (act && act !== semi) t.classList.toggle(act, i < idx); });
    }
    btns[0].style.cursor = btns[1].style.cursor = 'pointer';
    btns[0].addEventListener('click', function () { go(-1); });
    btns[1].addEventListener('click', function () { go(1); });
  });

  // 4. Pricing plan toggle and any other single-choice pill rows (Guesty pricing).
  $$('[class*="PricingPlansBlock_"][role="tab"], [class*="PricingPlansBlock_toggle"] > *').forEach(function (pill, i, all) {
    var active = hashed('PricingPlansBlock_active__'); if (!active) return;
    pill.addEventListener('click', function () { all.forEach(function (p) { p.classList.remove(active); }); pill.classList.add(active); });
  });

  // 5. Webflow dropdown accordions (DoorLoop FAQ).
  $$('.w-dropdown').forEach(function (dd) {
    var toggle = dd.querySelector('.w-dropdown-toggle'), list = dd.querySelector('.w-dropdown-list'); if (!toggle || !list) return;
    list.style.overflow = 'hidden'; list.style.transition = 'height .3s ease'; list.style.display = 'block'; list.style.position = 'static';
    toggle.addEventListener('click', function () {
      var open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', !open); toggle.classList.toggle('w--open', !open); list.classList.toggle('w--open', !open);
      list.style.height = open ? '0px' : list.scrollHeight + 'px';
      var icon = dd.querySelector('.faq_icon'); if (icon) { icon.style.transition = 'transform .3s'; icon.style.transform = open ? '' : 'rotate(180deg)'; }
    });
  });

  // 6. Vertical rotating word list (Hospitable "Syncs with"). One name moves up every two seconds.
  $$('.framer-slideshow-axis-y > div > ul, .framer-slideshow-axis-y ul').forEach(function (ul) {
    if (ul.dataset.kit) return; ul.dataset.kit = '1';
    var m = (ul.style.transform || '').match(/translateY\((-?[\d.]+)px\)/), base = m ? parseFloat(m[1]) : 0;
    function h() { var li = ul.firstElementChild, box = li && (li.firstElementChild || li); return box ? box.getBoundingClientRect().height : 0; }
    setInterval(function () {
      var d = h(); if (!d) return;
      ul.style.transition = 'transform .6s cubic-bezier(.4,0,.2,1)'; ul.style.transform = 'translateY(' + (base - d) + 'px)';
      setTimeout(function () { ul.style.transition = 'none'; ul.appendChild(ul.firstElementChild); ul.style.transform = 'translateY(' + base + 'px)'; }, 650);
    }, 2000);
  });

  // 7. Links go nowhere in the kit.
  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a'); if (a) e.preventDefault(); });
})();
