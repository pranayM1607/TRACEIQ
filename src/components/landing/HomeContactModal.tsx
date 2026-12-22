import React, { useState } from 'react';
import { X, Send, CheckCircle2, MessageSquare } from 'lucide-react';

interface HomeContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultTopic?: string;
  isDark?: boolean;
}

export const HomeContactModal: React.FC<HomeContactModalProps> = ({
  isOpen,
  onClose,
  defaultTopic = 'General Inquiry',
  isDark = false,
}) => {
  const [topic, setTopic] = useState(defaultTopic);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !message.trim()) return;
    setSent(true);
    setTimeout(() => {
      setSent(false);
      setName('');
      setEmail('');
      setMessage('');
      onClose();
    }, 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fade-in font-sans">
      <div
        className={`w-full max-w-lg rounded-3xl border shadow-2xl p-6 sm:p-8 overflow-hidden relative max-h-[90vh] flex flex-col ${
          isDark ? 'bg-[#141022] border-[#40355F] text-[#F5F3FF]' : 'bg-[#FFFFFF] border-[#E5E1F2] text-[#40355F]'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[#E5E1F2]/50 mb-4">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 rounded-xl bg-[#E5E1F2] text-[#8C78C0]">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-base">Send Us a Message</h3>
              <p className="text-xs text-[#8E87A5]">Reach the TraceIQ engineering & architecture advisory team.</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-xl text-[#8E87A5] hover:text-[#40355F] hover:bg-[#E5E1F2] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {sent ? (
          <div className="py-12 flex flex-col items-center justify-center text-center space-y-3 animate-fade-in">
            <div className="w-12 h-12 rounded-full bg-[#E5E1F2] text-[#40355F] flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6 text-[#8C78C0]" />
            </div>
            <h4 className="text-base font-bold">Message Dispatched</h4>
            <p className="text-xs text-[#635B7D] max-w-xs">
              Thank you for contacting TraceIQ. An architecture specialist will respond shortly.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Topic</label>
              <select
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className={`w-full rounded-xl px-3 py-2 text-xs border focus:outline-none focus:ring-1 focus:ring-[#8C78C0] cursor-pointer ${
                  isDark
                    ? 'bg-[#0E0B1A] border-white/[0.1] text-white'
                    : 'bg-[#F8F8F8] border-[#E5E1F2] text-[#40355F]'
                }`}
              >
                <option value="General Inquiry">General Architecture Inquiry</option>
                <option value="Technical Support">Technical Support</option>
                <option value="Enterprise Architecture">Enterprise Architecture Review</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Your Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jane Doe"
                  className={`w-full rounded-xl px-3 py-2 text-xs border focus:outline-none focus:ring-1 focus:ring-[#8C78C0] ${
                    isDark
                      ? 'bg-[#0E0B1A] border-white/[0.1] text-white'
                      : 'bg-[#F8F8F8] border-[#E5E1F2] text-[#40355F]'
                  }`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jane@company.com"
                  className={`w-full rounded-xl px-3 py-2 text-xs border focus:outline-none focus:ring-1 focus:ring-[#8C78C0] ${
                    isDark
                      ? 'bg-[#0E0B1A] border-white/[0.1] text-white'
                      : 'bg-[#F8F8F8] border-[#E5E1F2] text-[#40355F]'
                  }`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Message</label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe your architecture requirements or question..."
                className={`w-full rounded-xl p-3 text-xs border focus:outline-none focus:ring-1 focus:ring-[#8C78C0] ${
                  isDark
                    ? 'bg-[#0E0B1A] border-white/[0.1] text-white'
                    : 'bg-[#F8F8F8] border-[#E5E1F2] text-[#40355F]'
                }`}
              ></textarea>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl bg-[#8C78C0] hover:bg-[#7964AD] text-white font-bold text-xs flex items-center justify-center space-x-2 transition-all shadow-md btn-interaction cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Message</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default HomeContactModal;
