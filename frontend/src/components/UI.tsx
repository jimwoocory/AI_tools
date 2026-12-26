import { type ReactNode, type ButtonHTMLAttributes, useState } from 'react'
import { Link } from 'react-router-dom'
import * as Dialog from '@radix-ui/react-dialog'
import * as Menu from '@radix-ui/react-dropdown-menu'
import * as Tooltip from '@radix-ui/react-tooltip'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  CircleAlert,
  LoaderCircle,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useAction } from '../lib/state'
import { explain } from '../lib/api'

export function IconButton({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button type="button" className={'icon-btn ' + className} aria-label={label} {...props}>
          {children}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tooltip" sideOffset={6}>
          {label}
          <Tooltip.Arrow />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
export function Modal({
  title,
  description,
  children,
  onClose,
  wide = false,
  className = '',
  footer,
}: {
  title: string
  description?: string
  children: ReactNode
  onClose: () => void
  wide?: boolean
  className?: string
  footer?: ReactNode
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(o) => {
        if (!o) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className={'modal ' + (wide ? 'wide ' : '') + className}
          aria-describedby={undefined}
        >
          <div className="modal-header">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              {description && <Dialog.Description>{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <button type="button" className="icon-btn" aria-label="关闭">
                <X size={19} />
              </button>
            </Dialog.Close>
          </div>
          <div className="modal-body">{children}</div>
          {footer && <div className="modal-footer">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function Confirm({
  title,
  description,
  action = '删除',
  onConfirm,
  onClose,
}: {
  title: string
  description: string
  action?: string
  onConfirm: () => Promise<unknown>
  onClose: () => void
}) {
  const { pending, act } = useAction()
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button
            className="btn danger"
            disabled={pending}
            onClick={() =>
              act(async () => {
                await onConfirm()
                onClose()
              })
            }
          >
            {action}
          </button>
        </>
      }
    >
      <p className="confirm-text">{description}</p>
    </Modal>
  )
}
export type Option = {
  label: string
  icon?: LucideIcon
  onSelect: () => void
  danger?: boolean
  checked?: boolean
  divider?: boolean
  hint?: string
  disabled?: boolean
}
export function Dropdown({
  trigger,
  label,
  items,
  className = 'icon-btn',
  align = 'end',
  title,
}: {
  trigger: ReactNode
  label: string
  items: Option[]
  className?: string
  align?: 'start' | 'center' | 'end'
  title?: string
}) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger asChild>
        <button type="button" aria-label={label} className={className}>
          {trigger}
        </button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="menu" sideOffset={6} align={align} collisionPadding={12}>
          {title && <Menu.Label>{title}</Menu.Label>}
          {items.map(({ label, icon: Icon, checked, danger, divider, hint, onSelect, disabled }, i) => (
            <div key={label + i}>
              {divider && <Menu.Separator />}
              <Menu.Item
                disabled={disabled}
                onSelect={onSelect}
                className={'menu-item ' + (danger ? 'red' : '')}
              >
                {Icon && <Icon size={16} />}
                <span>
                  {label}
                  {hint && <small>{hint}</small>}
                </span>
                {checked && <Check size={15} className="accent" />}
              </Menu.Item>
            </div>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function PageTitle({
  title,
  sub,
  children,
}: {
  title: ReactNode
  sub?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children && <div className="row wrap">{children}</div>}
    </div>
  )
}
export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon
  title: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <span>
        <Icon size={26} strokeWidth={1.6} />
      </span>
      <h3>{title}</h3>
      {children}
    </div>
  )
}
export function Loading({ text = '加载中…' }: { text?: string }) {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" size={18} />
      {text}
    </div>
  )
}
export function Failure({ error, back }: { error: unknown; back?: string }) {
  return (
    <Empty icon={CircleAlert} title={explain(error)}>
      {back ? (
        <Link className="btn" to={back}>
          <ArrowLeft size={15} />
          返回
        </Link>
      ) : (
        <button className="btn" onClick={() => location.reload()}>
          重新加载
        </button>
      )}
    </Empty>
  )
}
export function SearchBox({
  value,
  onChange,
  placeholder = '搜索',
  className = '',
}: {
  value: string
  onChange: (s: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <label className={'search-box ' + className}>
      <Search size={17} />
      <input
        type="search"
        maxLength={150}
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
export function Filter({
  active,
  values,
  select,
}: {
  active: string
  values: string[]
  select: (v: string) => void
}) {
  return (
    <div className="filter">
      {values.map((x) => (
        <button type="button" key={x} aria-pressed={x === active} onClick={() => select(x)}>
          {x}
        </button>
      ))}
    </div>
  )
}
export function Select({
  value,
  options,
  onChange,
  label,
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
  label: string
}) {
  return (
    <span className="native-select">
      <select
        className="field"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
      <ChevronDown size={15} />
    </span>
  )
}

export function DisableOnSubmit({
  onSubmit,
  children,
  className = 'stack',
  submit = '保存',
  disabled = false,
}: {
  onSubmit: () => Promise<unknown>
  children: ReactNode
  className?: string
  submit?: string
  disabled?: boolean
}) {
  const [error, setError] = useState('')
  const { act, pending } = useAction()
  return (
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault()
        void act(async () => {
          setError('')
          try {
            await onSubmit()
          } catch (e) {
            setError(explain(e))
          }
        })
      }}
    >
      {children}
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      <div className="row end">
        <button type="submit" className="btn primary" disabled={pending || disabled}>
          {pending && <LoaderCircle size={15} className="spin" />}
          {submit}
        </button>
      </div>
    </form>
  )
}
