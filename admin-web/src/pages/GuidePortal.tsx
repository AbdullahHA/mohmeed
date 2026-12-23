import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useGuidePortalAuth } from '../context/GuidePortalAuthContext';
import { friendlyDbError } from '../lib/friendlyError';

type Conversation = {
  id: string;
  tourist_user_id: string;
  last_message_at: string;
  tourist_name?: string;
};

type Message = {
  id: string;
  conversation_id: string;
  sender_type: 'tourist' | 'guide';
  sender_id: string;
  body: string;
  created_at: string;
};

export default function GuidePortal() {
  const { session, guide, loading, signOut } = useGuidePortalAuth();

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">جاري التحميل...</div>;
  }
  if (!session) return <Navigate to="/guide-portal/login" replace />;

  if (!guide) {
    return (
      <PortalShell onSignOut={signOut}>
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-2 text-center">
          <p className="text-sm font-semibold text-foreground">هذا الحساب غير مرتبط بملف مرشد سياحي</p>
          <p className="text-xs text-muted-foreground">تواصل مع فريق يلا نسافر إذا تعتقد إن هذا خطأ.</p>
        </div>
      </PortalShell>
    );
  }

  if (guide.status !== 'approved') {
    return (
      <PortalShell onSignOut={signOut}>
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-2 text-center">
          <p className="text-sm font-semibold text-foreground">
            {guide.status === 'suspended' ? 'حسابك موقوف' : 'حسابك غير مفعّل حاليًا'}
          </p>
          <p className="text-xs text-muted-foreground">
            {guide.status === 'suspended'
              ? 'تم إيقاف ملفك من قبل الإدارة — تواصل مع فريق يلا نسافر لمعرفة السبب.'
              : 'تواصل مع فريق يلا نسافر لمعرفة حالة ملفك.'}
          </p>
        </div>
      </PortalShell>
    );
  }

  return (
    <PortalShell onSignOut={signOut}>
      <GuideDashboard />
    </PortalShell>
  );
}

function PortalShell({ children, onSignOut }: { children: React.ReactNode; onSignOut: () => void }) {
  return (
    <div className="min-h-screen bg-background">
      <div className="flex items-center justify-between border-b border-border bg-card px-4 py-3 md:px-6">
        <div>
          <div className="text-sm font-bold text-foreground">بوابة المرشدين السياحيين</div>
          <div className="text-xs text-muted-foreground">يلا نسافر</div>
        </div>
        <button onClick={onSignOut} className="rounded-md px-3 py-2 text-xs font-semibold text-destructive hover:bg-muted">
          تسجيل الخروج
        </button>
      </div>
      <div className="p-4 md:p-6">{children}</div>
    </div>
  );
}

function GuideDashboard() {
  const [tab, setTab] = useState<'chat' | 'profile'>('chat');
  return (
    <div>
      <div className="mb-4 flex gap-1">
        <button
          onClick={() => setTab('chat')}
          className={`rounded-full border px-4 py-1.5 text-xs font-bold transition-colors ${
            tab === 'chat' ? 'border-primary bg-secondary text-primary-ink' : 'border-border text-foreground hover:bg-muted'
          }`}
        >
          المحادثات
        </button>
        <button
          onClick={() => setTab('profile')}
          className={`rounded-full border px-4 py-1.5 text-xs font-bold transition-colors ${
            tab === 'profile' ? 'border-primary bg-secondary text-primary-ink' : 'border-border text-foreground hover:bg-muted'
          }`}
        >
          ملفي الشخصي
        </button>
      </div>
      {tab === 'chat' ? <ConversationsPanel /> : <ProfilePanel />}
    </div>
  );
}

function ConversationsPanel() {
  const { guide } = useGuidePortalAuth();
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  const loadConversations = async () => {
    if (!guide) return;
    const { data } = await supabase
      .from('tour_guide_conversations')
      .select('id,tourist_user_id,last_message_at')
      .eq('guide_id', guide.id)
      .order('last_message_at', { ascending: false });
    const rows = data ?? [];
    const touristIds = Array.from(new Set(rows.map((r) => r.tourist_user_id)));
    const { data: profiles } = touristIds.length
      ? await supabase.from('profiles').select('id,name').in('id', touristIds)
      : { data: [] as { id: string; name: string }[] };
    const names: Record<string, string> = {};
    (profiles ?? []).forEach((p) => (names[p.id] = p.name));
    setConversations(rows.map((r) => ({ ...r, tourist_name: names[r.tourist_user_id] ?? 'سائح' })));
  };

  useEffect(() => {
    loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guide?.id]);

  const openConversation = async (c: Conversation) => {
    setSelected(c);
    const { data } = await supabase
      .from('tour_guide_messages')
      .select('id,conversation_id,sender_type,sender_id,body,created_at')
      .eq('conversation_id', c.id)
      .order('created_at', { ascending: true });
    setMessages(data ?? []);
    // Mark the tourist's unread messages as read now that the guide opened
    // this conversation — "participant marks messages read" (0074) only
    // lets read_at actually change, everything else snaps back.
    await supabase
      .from('tour_guide_messages')
      .update({ read_at: new Date().toISOString() })
      .eq('conversation_id', c.id)
      .eq('sender_type', 'tourist')
      .is('read_at', null);
  };

  useEffect(() => {
    if (!selected) return;
    const channel = supabase
      .channel(`tour_guide_messages_${selected.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'tour_guide_messages', filter: `conversation_id=eq.${selected.id}` },
        (payload) => {
          setMessages((prev) => (prev.some((m) => m.id === (payload.new as Message).id) ? prev : [...prev, payload.new as Message]));
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [selected]);

  const sendReply = async () => {
    if (!selected || !guide || !reply.trim()) return;
    setSending(true);
    const { error: insertError } = await supabase.from('tour_guide_messages').insert({
      conversation_id: selected.id,
      sender_type: 'guide',
      sender_id: guide.id,
      body: reply.trim(),
    });
    setSending(false);
    if (insertError) return;
    setReply('');
    loadConversations();
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[280px_1fr]">
      <div className="surface-card overflow-hidden">
        {conversations === null ? (
          <div className="p-4 text-sm text-muted-foreground">جاري التحميل...</div>
        ) : conversations.length === 0 ? (
          <div className="p-4 text-sm text-muted-foreground">ما فيه محادثات بعد.</div>
        ) : (
          <div className="divide-y divide-border">
            {conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => openConversation(c)}
                className={`block w-full p-3 text-right text-sm transition-colors hover:bg-muted ${
                  selected?.id === c.id ? 'bg-muted' : ''
                }`}
              >
                <div className="font-bold text-foreground">{c.tourist_name}</div>
                <div className="text-xs text-muted-foreground">{new Date(c.last_message_at).toLocaleString('ar-SA-u-ca-gregory-nu-latn')}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="surface-card flex min-h-[60vh] flex-col p-4">
        {!selected ? (
          <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">اختر محادثة من القائمة</div>
        ) : (
          <>
            <div className="flex-1 space-y-2 overflow-y-auto">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[85%] rounded-lg p-2.5 text-sm ${
                    m.sender_type === 'guide' ? 'mr-auto bg-primary text-primary-foreground' : 'ml-auto bg-secondary text-foreground'
                  }`}
                >
                  <div>{m.body}</div>
                  <div className={`mt-1 text-xs ${m.sender_type === 'guide' ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                    {new Date(m.created_at).toLocaleString('ar-SA-u-ca-gregory-nu-latn')}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <textarea
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                rows={2}
                placeholder="اكتب ردّك..."
                className="input flex-1"
              />
              <button
                onClick={sendReply}
                disabled={sending || !reply.trim()}
                className="shrink-0 rounded-full whitespace-nowrap bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                إرسال
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

function ProfilePanel() {
  const { guide, refreshGuide } = useGuidePortalAuth();
  const [bio, setBio] = useState(guide?.bio ?? '');
  const [specialties, setSpecialties] = useState((guide?.specialties ?? []).join(', '));
  const [priceLabel, setPriceLabel] = useState(guide?.price_label ?? '');
  const [photoUrl, setPhotoUrl] = useState(guide?.photo_url ?? '');
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!guide) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    setSaved(false);
    if (!file.type.startsWith('image/')) {
      setPhotoError('الملف المختار ليس صورة');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError('حجم الصورة أكبر من 10 ميجابايت');
      return;
    }
    setPhotoUploading(true);
    const ext = file.name.includes('.') ? file.name.split('.').pop() : 'jpg';
    // `<tour_guide_id>/<filename>` — the storage policy's "guide manages
    // own photo" check (0074_tour_guides.sql) only recognizes this path
    // shape as belonging to the signed-in guide.
    const path = `${guide.id}/${Date.now()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from('tour-guide-photos')
      .upload(path, file, { contentType: file.type, upsert: true });
    setPhotoUploading(false);
    if (uploadError) {
      setPhotoError(`تعذّر رفع الصورة: ${uploadError.message}`);
      return;
    }
    const { data } = supabase.storage.from('tour-guide-photos').getPublicUrl(path);
    setPhotoUrl(data.publicUrl);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    setError(null);
    // Only bio/specialties/price_label/photo_url actually take effect —
    // guard_tour_guide_write (0074) silently reverts any other column a
    // guide tries to change, so this form never exposes them.
    const { error: updateError } = await supabase
      .from('tour_guides')
      .update({
        bio: bio.trim(),
        specialties: specialties.split(',').map((s) => s.trim()).filter(Boolean),
        price_label: priceLabel.trim(),
        photo_url: photoUrl || null,
      })
      .eq('id', guide.id);
    setSaving(false);
    if (updateError) {
      setError(friendlyDbError(updateError));
      return;
    }
    setSaved(true);
    await refreshGuide();
  };

  return (
    <div className="surface-card max-w-xl p-5">
      <h2 className="mb-1 text-sm font-bold text-foreground">{guide.full_name}</h2>
      <p className="mb-4 text-xs text-muted-foreground">الاسم والوجهة واللغات تتطلب مراجعة الإدارة — تقدر تعدّل البيانات التالية فقط.</p>

      <div className="flex flex-col gap-4">
        <Field label="نبذة عنك">
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={4} className="input" />
        </Field>

        <Field label="التخصصات (افصل بفاصلة)">
          <input value={specialties} onChange={(e) => setSpecialties(e.target.value)} className="input" />
        </Field>

        <Field label="السعر (نص حر يظهر في ملفك)">
          <input value={priceLabel} onChange={(e) => setPriceLabel(e.target.value)} className="input" />
        </Field>

        <Field label="صورتك الشخصية">
          <input type="file" accept="image/*" onChange={handlePhotoChange} className="block w-full text-xs text-muted-foreground" />
          {photoUploading ? <p className="mt-1 text-xs text-muted-foreground">جاري رفع الصورة...</p> : null}
          {photoError ? <p className="mt-1 text-xs text-destructive">{photoError}</p> : null}
          {photoUrl ? <img src={photoUrl} alt="" className="mt-2 h-24 w-24 rounded-full object-cover" /> : null}
        </Field>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {saved ? <p className="text-sm text-success-ink">تم حفظ التعديلات.</p> : null}

        <div>
          <button
            onClick={handleSave}
            disabled={saving || photoUploading}
            className="rounded-full whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {saving ? 'جاري الحفظ...' : 'حفظ'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}
