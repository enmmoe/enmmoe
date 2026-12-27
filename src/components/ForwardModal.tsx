import React, { useState } from 'react';
import { Check, Users } from 'lucide-react';
import { SocialConversation, SocialMessage, Story, User } from '../types';
import { INITIAL_CREATORS } from '../data/socialMockData';
import { IS_PRODUCTION_BUILD } from '../utils/socialSync';
import { useLanguage } from '../utils/i18n';
import { AppIcon, Avatar, BottomSheet, EmptyState, SearchBar, VerifiedBadge, useToast } from './ui';

export interface ForwardMessagePayload {
  text: string;
  mediaType?: SocialMessage['mediaType'];
  mediaUrl?: string;
  voiceDuration?: number;
  storyReply?: SocialMessage['storyReply'];
  isForwarded?: boolean;
  forwardedFrom?: SocialMessage['forwardedFrom'];
}

interface ForwardModalProps {
  isOpen: boolean;
  onClose: () => void;
  messageToForward: SocialMessage | null;
  storyToShare?: Story | null;
  conversations: SocialConversation[];
  creators?: User[];
  onForward: (
    targetConvId: string,
    payload: ForwardMessagePayload
  ) => Promise<boolean> | boolean | void;
}

interface ForwardTarget {
  id: string;
  name: string;
  avatar: string;
  isVerified?: boolean;
  username?: string;
}

export const ForwardModal: React.FC<ForwardModalProps> = ({
  isOpen,
  onClose,
  messageToForward,
  storyToShare,
  conversations,
  creators = [],
  onForward,
}) => {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [sentMap, setSentMap] = useState<Record<string, boolean>>({});
  const [sendingTargetId, setSendingTargetId] = useState<string | null>(null);

  const convTargets: ForwardTarget[] = conversations.map((c) => {
    const p = c.participants[0];
    return {
      id: c.id,
      name: c.type === 'group' ? c.title || 'Group' : p?.name || 'Chat',
      avatar: p?.avatar || '',
      isVerified: p?.isVerified || false,
      username: p?.username,
    };
  });

  const directoryPool =
    creators.length > 0 ? creators : IS_PRODUCTION_BUILD ? [] : INITIAL_CREATORS;
  const allTargets: ForwardTarget[] = [...convTargets];
  directoryPool.forEach((creator) => {
    if (!allTargets.some((t) => t.name.toLowerCase() === creator.name.toLowerCase())) {
      allTargets.push({
        id: creator.id,
        name: creator.name,
        avatar: creator.avatar,
        isVerified: creator.isVerified,
        username: creator.username,
      });
    }
  });

  const filteredTargets = allTargets.filter(
    (t) =>
      t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (t.username && t.username.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const handleClose = () => {
    setSentMap({});
    setSendingTargetId(null);
    onClose();
  };

  const handleSendToPerson = async (target: ForwardTarget) => {
    if ((!messageToForward && !storyToShare) || sendingTargetId) return;
    setSendingTargetId(target.id);

    const payload: ForwardMessagePayload = storyToShare
      ? {
          text: storyToShare.caption
            ? `Shared ${storyToShare.authorName}'s story: "${storyToShare.caption}"`
            : `Shared ${storyToShare.authorName}'s story`,
          storyReply: {
            storyId: storyToShare.id,
            authorId: storyToShare.authorId,
            authorName: storyToShare.authorName,
            thumbnailUrl: storyToShare.thumbnailUrl || storyToShare.mediaUrl,
            storyCaption: storyToShare.caption,
          },
        }
      : {
          text: messageToForward!.text,
          mediaType: messageToForward!.mediaType,
          mediaUrl: messageToForward!.mediaUrl,
          voiceDuration: messageToForward!.voiceDuration,
          storyReply: messageToForward!.storyReply,
          isForwarded: true,
          forwardedFrom: {
            messageId: messageToForward!.id,
            senderId: messageToForward!.senderId,
            senderName: messageToForward!.senderName,
            originalTimestamp: messageToForward!.timestamp,
          },
        };

    try {
      const ok = await onForward(target.id, payload);
      if (ok === false) {
        setSendingTargetId(null);
        return;
      }

      setSentMap((prev) => ({ ...prev, [target.id]: true }));
      showToast(`${t('sent', 'Sent')} · ${target.name}`, { type: 'success', durationMs: 1800 });

      setTimeout(() => {
        setSentMap({});
        setSendingTargetId(null);
        onClose();
      }, 350);
    } catch {
      setSendingTargetId(null);
    }
  };

  return (
    <BottomSheet
      isOpen={Boolean(isOpen && (messageToForward || storyToShare))}
      onClose={handleClose}
      title={storyToShare ? t('share_story', 'Share Story') : t('forward_message', 'Forward Message')}
    >
      <div className="px-4 py-3 space-y-4">
        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={t('search', 'Search')}
        />

        {filteredTargets.length === 0 ? (
          <EmptyState
            icon={<AppIcon icon={Users} size="hero" />}
            title={t('no_matching_people', 'No Matching People')}
            description={searchQuery ? `"${searchQuery}"` : ''}
          />
        ) : (
          <div className="grid grid-cols-3 gap-x-3 gap-y-5 pt-1 pb-4">
            {filteredTargets.map((person) => {
              const isSent = Boolean(sentMap[person.id]);
              const isBusy = sendingTargetId === person.id;
              return (
                <button
                  key={person.id}
                  type="button"
                  aria-label={person.name}
                  aria-pressed={isSent}
                  disabled={isSent || Boolean(sendingTargetId)}
                  onClick={() => handleSendToPerson(person)}
                  className={`flex flex-col items-center text-center cursor-pointer ios-press disabled:cursor-not-allowed ${
                    isBusy ? 'opacity-70' : ''
                  }`}
                >
                  <div className="relative">
                    <Avatar src={person.avatar} name={person.name} size="lg" />
                    {isSent && (
                      <div className="absolute inset-0 rounded-full bg-black/55 flex items-center justify-center text-white">
                        <AppIcon icon={Check} size="xl" weight="emphasis" className="text-[#0A84FF]" />
                      </div>
                    )}
                  </div>

                  <div className="mt-1.5 flex items-center justify-center gap-1 max-w-[96px]">
                    <span className="text-[13px] font-medium line-clamp-1">{person.name}</span>
                    {person.isVerified && <VerifiedBadge size={12} />}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
