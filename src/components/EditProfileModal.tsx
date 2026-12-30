import React, { useState, useEffect } from 'react';
import { Check } from 'lucide-react';
import { User } from '../types';
import { ENMMOE_AVATARS } from '../data/enmmoeAvatars';
import { AppIcon, Avatar, BackButton, Dialog, FullScreenScreen, useToast } from './ui';
import { useLanguage } from '../utils/i18n';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  onSave: (updatedData: Partial<User>) => void;
}

export const EditProfileModal: React.FC<EditProfileModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onSave,
}) => {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const [name, setName] = useState(currentUser.name || '');
  const [username, setUsername] = useState(currentUser.username || '');
  const [bio, setBio] = useState(currentUser.bio || '');
  const [avatar, setAvatar] = useState(currentUser.avatar || ENMMOE_AVATARS[0].src);
  const [error, setError] = useState<string | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setName(currentUser.name || '');
      setUsername(currentUser.username || '');
      setBio(currentUser.bio || '');
      setAvatar(currentUser.avatar || ENMMOE_AVATARS[0].src);
      setError(null);
      setShowDiscardConfirm(false);
    }
  }, [isOpen, currentUser]);

  const hasUnsavedTextChanges =
    name.trim() !== (currentUser.name || '').trim() ||
    username.replace(/^@/, '').trim() !== (currentUser.username || '').trim() ||
    bio.trim() !== (currentUser.bio || '').trim();

  const requestClose = () => {
    if (hasUnsavedTextChanges) {
      setShowDiscardConfirm(true);
      return;
    }
    onClose();
  };

  const handleSelectAvatar = (selectedSrc: string) => {
    setAvatar(selectedSrc);
    onSave({ avatar: selectedSrc });
  };

  const handleSave = () => {
    const cleanedUsername = username.replace(/^@/, '').trim();
    if (!name.trim()) {
      setError('Display name cannot be empty');
      return;
    }
    if (!cleanedUsername) {
      setError('Username cannot be empty');
      return;
    }

    onSave({
      name: name.trim(),
      username: cleanedUsername,
      bio: bio.trim(),
      avatar,
    });
    showToast(t('status_updated', 'Profile saved'), { type: 'success' });
    onClose();
  };

  const selectedAvatarOption = ENMMOE_AVATARS.find((item) => item.src === avatar);
  const isCustomStudioAvatar = !selectedAvatarOption && Boolean(avatar?.startsWith('data:image/'));

  return (
    <FullScreenScreen
      id="edit-profile-modal-sheet"
      isOpen={isOpen}
      onClose={requestClose}
      title={t('edit_profile', 'Edit Profile')}
      hideHeaderBorder
      bgClassName="bg-white dark:bg-[#000000]"
      headerBgClassName="bg-white dark:bg-[#000000] border-0"
      leftAction={
        <BackButton id="edit-profile-back-btn" onClick={requestClose} />
      }
      headerRight={
        <button
          id="edit-profile-save-btn"
          type="button"
          onClick={handleSave}
          className="min-h-[44px] px-1 text-[17px] font-semibold text-[#0A84FF] cursor-pointer ios-press bg-transparent border-0"
        >
          {t('save_button', 'Save')}
        </button>
      }
      bodyClassName="select-none bg-white dark:bg-[#000000]"
    >
      <div className="px-4 pt-1 pb-6 space-y-5 bg-white dark:bg-[#000000]">
        {/* Current Profile Image Preview + Avatar Picker */}
        <div className="bg-white dark:bg-[#000000] space-y-3.5">
          <div className="flex items-center gap-3.5">
            <Avatar
              src={avatar}
              name={name || 'User'}
              size="lg"
              className="rounded-full shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[16px] font-semibold text-black dark:text-white leading-snug">
                Profile Photo
              </p>
              <p className="text-[13px] text-[#636366] dark:text-[#98989D] mt-0.5">
                {selectedAvatarOption
                  ? selectedAvatarOption.label
                  : isCustomStudioAvatar
                  ? 'Custom Photo'
                  : 'Choose an icon below'}
              </p>
            </div>
          </div>

          <div
            id="enmmoe-avatar-grid"
            role="radiogroup"
            aria-label={t('enmmoe_profile_icons', 'enmmoe profile icons')}
            className="grid grid-cols-4 sm:grid-cols-6 gap-3"
          >
            {ENMMOE_AVATARS.map((item, idx) => {
              const isSelected = avatar === item.src;
              return (
                <button
                  key={item.id}
                  id={`avatar-option-${idx + 1}`}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  aria-label={`Select ${item.label} avatar`}
                  onClick={() => handleSelectAvatar(item.src)}
                  className={`group relative aspect-square rounded-2xl overflow-hidden cursor-pointer transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] ${
                    isSelected
                      ? 'ring-[2.5px] ring-[#0A84FF]'
                      : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  <img
                    src={item.src}
                    alt={item.label}
                    className="w-full h-full object-cover"
                    loading="eager"
                  />
                  {isSelected && (
                    <span className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full bg-[#0A84FF] text-white flex items-center justify-center">
                      <AppIcon icon={Check} size={12} weight="emphasis" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#000000] border border-[#FF3B30]/35 dark:border-[#FF453A]/40 text-[#D70015] dark:text-[#FF453A] text-[14px] font-medium">
            {error}
          </div>
        )}

        <div className="bg-white dark:bg-[#000000] space-y-4">
          <div className="space-y-1.5 w-full">
            <label
              htmlFor="edit-profile-name-input"
              className="block text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1 text-start"
            >
              {t('name', 'Display Name')}
            </label>
            <input
              id="edit-profile-name-input"
              type="text"
              autoComplete="name"
              enterKeyHint="next"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder={t('your_name_placeholder', 'Your name')}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-[12px] bg-white dark:bg-[#000000] text-[16px] text-black dark:text-white placeholder:text-[#636366] dark:placeholder:text-[#98989D] border border-black/[0.12] dark:border-white/[0.16] focus:outline-none focus:border-[#0A84FF] transition-colors text-start"
            />
          </div>

          <div className="space-y-1.5 w-full">
            <label
              htmlFor="edit-profile-username-input"
              className="block text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1 text-start"
            >
              {t('username', 'Username')}
            </label>
            <input
              id="edit-profile-username-input"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setError(null);
              }}
              placeholder={t('username_placeholder', 'username')}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-[12px] bg-white dark:bg-[#000000] text-[16px] text-black dark:text-white placeholder:text-[#636366] dark:placeholder:text-[#98989D] border border-black/[0.12] dark:border-white/[0.16] focus:outline-none focus:border-[#0A84FF] transition-colors text-start"
            />
          </div>

          <div className="space-y-1.5 w-full">
            <label
              htmlFor="edit-profile-bio-input"
              className="block text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1 text-start"
            >
              {t('bio', 'Bio')}
            </label>
            <textarea
              id="edit-profile-bio-input"
              rows={4}
              enterKeyHint="done"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={t('bio_placeholder', 'Write a short bio...')}
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-white dark:bg-[#000000] text-[16px] text-black dark:text-white placeholder:text-[#636366] dark:placeholder:text-[#98989D] border border-black/[0.12] dark:border-white/[0.16] focus:outline-none focus:border-[#0A84FF] resize-none transition-colors text-start"
            />
          </div>
        </div>
      </div>

      <Dialog
        isOpen={showDiscardConfirm}
        onClose={() => setShowDiscardConfirm(false)}
        title={t('discard', 'Discard')}
        confirmLabel={t('discard', 'Discard')}
        cancelLabel={t('cancel', 'Cancel')}
        destructive
        onConfirm={() => {
          setShowDiscardConfirm(false);
          onClose();
        }}
      />
    </FullScreenScreen>
  );
};

