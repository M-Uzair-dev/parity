import type { ReactNode, SVGProps } from 'react';

type Props = SVGProps<SVGSVGElement>;
const line = (path: ReactNode) => function Icon(props: Props) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>{path}</svg>;
};

export const ArrowDown = line(<path d="M12 4v16m-7-7 7 7 7-7" />);
export const FileText = line(<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>);
export const Search = line(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.3-4.3" /></>);
export const Spark = line(<path d="M11 4c.8 4.8 2.7 6.700 7.500 7.500-4.800.8-6.700 2.700-7.500 7.500-.8-4.800-2.700-6.700-7.500-7.500C8.300 10.700 10.200 8.800 11 4zM19 3v4m2-2h-4" />);
export const Bolt = line(<path d="M13 3 5 13.500h6L10.500 21 19 10h-6z" />);
export const Shield = line(<><path d="M12 3 5 5.800v5.400c0 4.400 2.900 7.900 7 9.800 4.100-1.900 7-5.400 7-9.800V5.800z" /><path d="m9 12 2.200 2.200L15.300 10" /></>);
export const Bars = line(<path d="M4 20v-6h3.500v6zm6.250 0V9h3.500v11zm6.250 0V4H20v16z" />);
export const Copy = line(<><rect x="9" y="9" width="11" height="11" rx="2.500" /><path d="M5.500 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v.5" /></>);
export const Undo = line(<path d="M4 9h10.500a5.500 5.500 0 0 1 0 11H8M4 9l4.500-4.500M4 9l4.500 4.500" />);
export const Clip = line(<path d="m20 11.500-8.300 8.300a5 5 0 0 1-7.100-7.100l8.700-8.700a3.300 3.300 0 0 1 4.700 4.700l-8.600 8.600a1.700 1.700 0 0 1-2.400-2.400l7.800-7.800" />);
export const Plus = line(<path d="M12 5v14M5 12h14" />);

export function CheckCircle(props: Props) {
  return <svg viewBox="0 0 24 24" aria-hidden {...props}><circle cx="12" cy="12" r="11" fill="currentColor" /><path d="m7.300 12.300 3.100 3.100 6.300-6.600" fill="none" stroke="#fff" strokeWidth="2.300" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
export function AlertCircle(props: Props) {
  return <svg viewBox="0 0 24 24" aria-hidden {...props}><circle cx="12" cy="12" r="11" fill="currentColor" /><path d="M12 6.500v6.800" stroke="#fff" strokeWidth="2.500" strokeLinecap="round" /><circle cx="12" cy="17.200" r="1.500" fill="#fff" /></svg>;
}
