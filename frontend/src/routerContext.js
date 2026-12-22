import { createContext, useContext } from 'react';

export const RouterContext = createContext({
  path: window.location.pathname || '/',
  navigate: () => {}
});

export const useLocation = () => {
  const { path } = useContext(RouterContext);
  return { pathname: path };
};

export const useNavigate = () => {
  const { navigate } = useContext(RouterContext);
  return navigate;
};
