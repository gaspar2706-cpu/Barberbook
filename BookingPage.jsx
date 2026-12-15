'use client';

import { useCallback, useEffect, useState } from 'react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
);

const ERRORS = {
  slot_unavailable: 'Esse horário acabou de ser ocupado. Escolha outro.',
  invalid_phone: 'Telefone inválido. Use DDD + número.',
  invalid_name: 'Informe seu nome.',
  tenant_unavailable: 'Esta barbearia está indisponível no momento.',
  invalid_service: 'Serviço indisponível.',
};

function friendlyError(err) {
  const key = Object.keys(ERRORS).find((k) => err?.message?.includes(k));
  return key ? ERRORS[key] : 'Não foi possível concluir. Tente novamente.';
}

export default function BookingPage({ slug }) {
  const [tenant, setTenant] = useState(null);
  const [professionals, setProfessionals] = useState([]);
  const [services, setServices] = useState([]);
  const [status, setStatus] = useState('loading'); // loading | ready | unavailable

  const [proId, setProId] = useState(null);
  const [serviceId, setServiceId] = useState(null);
  const [date, setDate] = useState('');
  const [slots, setSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slot, setSlot] = useState(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);

  const tz = tenant?.timezone || 'America/Sao_Paulo';
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: tz });

  // ---- 1. Carrega barbearia, barbeiros e serviços ----
  useEffect(() => {
    (async () => {
      const { data: t } = await supabase
        .from('tenants')
        .select('id, name, timezone, phone, address')
        .eq('slug', slug)
        .maybeSingle();
      if (!t) return setStatus('unavailable');

      const [pros, svcs] = await Promise.all([
        supabase.from('professionals').select('id, name, bio, photo_url')
          .eq('tenant_id', t.id).eq('is_active', true).order('name'),
        supabase.from('services').select('id, name, description, duration_min')
          .eq('tenant_id', t.id).eq('is_active', true).order('name'),
      ]);
      setTenant(t);
      setProfessionals(pros.data || []);
      setServices(svcs.data || []);
      setDate(new Date().toLocaleDateString('en-CA', { timeZone: t.timezone }));
      setStatus('ready');
    })();
  }, [slug]);

  // ---- 2. Busca horários (servidor calcula jornada, bloqueios e conflitos) ----
  const loadSlots = useCallback(async (silent = false) => {
    if (!proId || !serviceId || !date) return setSlots([]);
    if (!silent) setSlotsLoading(true);
    const { data, error: rpcError } = await supabase.rpc('get_available_slots', {
      p_slug: slug,
      p_professional_id: proId,
      p_service_id: serviceId,
      p_date: date,
    });
    if (!rpcError) {
      const list = (data || []).map((r) => r.slot_start);
      setSlots(list);
      setSlot((current) => (current && list.includes(current) ? current : null));
    }
    setSlotsLoading(false);
  }, [slug, proId, serviceId, date]);

  useEffect(() => {
    setSlot(null);
    loadSlots();
    const timer = setInterval(() => loadSlots(true), 20000); // atualiza bloqueios/reservas
    return () => clearInterval(timer);
  }, [loadSlots]);

  // ---- 3. Salva o agendamento ----
  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const { data, error: rpcError } = await supabase.rpc('create_booking', {
      p_slug: slug,
      p_professional_id: proId,
      p_service_id: serviceId,
      p_start: slot,
      p_name: name,
      p_phone: phone,
      p_consent: consent,
    });
    setSubmitting(false);

    if (rpcError) {
      setError(friendlyError(rpcError));
      if (rpcError.message.includes('slot_unavailable')) loadSlots(true);
      return;
    }
    const row = Array.isArray(data) ? data[0] : data;
    setDone({ id: row.appointment_id, cancelToken: row.cancel_token, start: slot });
  }

  const fmtTime = (iso) =>
    new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: tz })
      .format(new Date(iso));
  const fmtDay = (iso) =>
    new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', timeZone: tz })
      .format(new Date(iso));

  const pro = professionals.find((p) => p.id === proId);
  const service = services.find((s) => s.id === serviceId);
  const canSubmit = proId && serviceId && slot && name.trim().length >= 2 && phone.trim() && consent;

  if (status === 'loading') return <main className="bk"><p>Carregando…</p><Styles /></main>;
  if (status === 'unavailable')
    return <main className="bk"><h1>Barbearia indisponível</h1><p>Esta página não está ativa no momento.</p><Styles /></main>;

  if (done)
    return (
      <main className="bk">
        <h1>Agendamento enviado ✅</h1>
        <div className="card">
          <p><strong>{service?.name}</strong> com {pro?.name}</p>
          <p>{fmtDay(done.start)} às {fmtTime(done.start)}</p>
          <p className="muted">Status: aguardando confirmação da barbearia.</p>
        </div>
        <Styles />
      </main>
    );

  return (
    <main className="bk">
      <header>
        <h1>{tenant.name}</h1>
        {tenant.address && <p className="muted">{tenant.address}</p>}
      </header>

      <section>
        <h2>1. Barbeiro</h2>
        <div className="grid">
          {professionals.map((p) => (
            <button key={p.id} type="button"
              className={`opt ${proId === p.id ? 'on' : ''}`} onClick={() => setProId(p.id)}>
              {p.photo_url && <img src={p.photo_url} alt="" />}
              <strong>{p.name}</strong>
              {p.bio && <span className="muted">{p.bio}</span>}
            </button>
          ))}
          {!professionals.length && <p className="muted">Nenhum barbeiro disponível.</p>}
        </div>
      </section>

      <section>
        <h2>2. Serviço</h2>
        <div className="grid">
          {services.map((s) => (
            <button key={s.id} type="button"
              className={`opt ${serviceId === s.id ? 'on' : ''}`} onClick={() => setServiceId(s.id)}>
              <strong>{s.name}</strong>
              <span className="muted">{s.duration_min} min</span>
              {s.description && <span className="muted">{s.description}</span>}
            </button>
          ))}
          {!services.length && <p className="muted">Nenhum serviço disponível.</p>}
        </div>
      </section>

      <section>
        <h2>3. Data e horário</h2>
        <input type="date" value={date} min={todayStr}
          onChange={(e) => setDate(e.target.value)} />
        {!proId || !serviceId ? (
          <p className="muted">Escolha o barbeiro e o serviço para ver os horários.</p>
        ) : slotsLoading ? (
          <p className="muted">Buscando horários…</p>
        ) : slots.length ? (
          <div className="slots">
            {slots.map((s) => (
              <button key={s} type="button"
                className={`slot ${slot === s ? 'on' : ''}`} onClick={() => setSlot(s)}>
                {fmtTime(s)}
              </button>
            ))}
          </div>
        ) : (
          <p className="muted">Sem horários livres nesta data.</p>
        )}
      </section>

      <form onSubmit={handleSubmit}>
        <h2>4. Seus dados</h2>
        <input placeholder="Seu nome" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        <input placeholder="WhatsApp com DDD" value={phone} inputMode="tel"
          onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
        <label className="check">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>Autorizo o uso dos meus dados para fins de agendamento (LGPD).</span>
        </label>
        {error && <p className="err">{error}</p>}
        <button className="cta" type="submit" disabled={!canSubmit || submitting}>
          {submitting ? 'Enviando…' : 'Confirmar agendamento'}
        </button>
      </form>
      <Styles />
    </main>
  );
}

function Styles() {
  return (
    <style>{`
      .bk{max-width:520px;margin:0 auto;padding:16px;font-family:system-ui,sans-serif;color:#1a1a1a}
      .bk h1{font-size:1.5rem;margin:0 0 4px}.bk h2{font-size:1.05rem;margin:24px 0 8px}
      .muted{color:#6b6b6b;font-size:.85rem}.err{color:#b00020;font-size:.9rem}
      .grid{display:grid;gap:8px}
      .opt{display:flex;flex-direction:column;gap:2px;text-align:left;padding:12px;border:1.5px solid #ddd;border-radius:10px;background:#fff;cursor:pointer}
      .opt img{width:48px;height:48px;border-radius:50%;object-fit:cover;margin-bottom:4px}
      .opt.on,.slot.on{border-color:#111;background:#111;color:#fff}.opt.on .muted{color:#ccc}
      .slots{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}
      .slot{padding:10px 0;border:1.5px solid #ddd;border-radius:8px;background:#fff;cursor:pointer}
      .bk input:not([type=checkbox]){width:100%;box-sizing:border-box;padding:12px;margin-bottom:8px;border:1.5px solid #ddd;border-radius:8px;font-size:1rem}
      .check{display:flex;gap:8px;align-items:flex-start;font-size:.85rem;margin:8px 0}
      .cta{width:100%;padding:14px;border:0;border-radius:10px;background:#111;color:#fff;font-size:1rem;cursor:pointer;margin-top:8px}
      .cta:disabled{opacity:.4;cursor:not-allowed}
      .card{border:1.5px solid #ddd;border-radius:10px;padding:12px}
    `}</style>
  );
}
