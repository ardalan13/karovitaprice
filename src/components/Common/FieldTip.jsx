import React, { useEffect, useRef, useState } from 'react';

/**
 * آیکون راهنمای کوچک کنار برچسب فیلدها.
 *
 * رفتار:
 *  - هاور با ماوس: متن راهنما باز می‌شود (با CSS، بدون تاخیر)
 *  - کلیک / لمس: متن باز و بسته می‌شود (روی موبایل هم کار می‌کند)
 *  - کلیک بیرون یا کلید Escape: بسته می‌شود
 *
 * Usage: <FieldTip text="توضیح کوتاه راهنما" />
 */
export default function FieldTip({ text }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!text) return null;

  return (
    <span ref={ref} className={`field-tip${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="field-tip-btn"
        aria-label="راهنمای این فیلد"
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        ؟
      </button>
      <span className="field-tip-bubble" role="tooltip">
        {text}
      </span>
    </span>
  );
}

/**
 * برچسب فیلد همراه با آیکون راهنما در همان خط.
 * داخل <label> استفاده می‌شود: <FieldLabel tip="...">عنوان فیلد</FieldLabel>
 */
export function FieldLabel({ tip, children, className = '', ...rest }) {
  return (
    <span className={`field-label-row ${className}`.trim()} {...rest}>
      {children}
      <FieldTip text={tip} />
    </span>
  );
}
