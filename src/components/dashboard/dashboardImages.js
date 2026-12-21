import livros01 from "../../assets/dashboard/livros-01.jpg";
import livros02 from "../../assets/dashboard/livros-02.jpg";
import livros03 from "../../assets/dashboard/livros-03.jpg";
import livros04 from "../../assets/dashboard/livros-04.jpg";
import livros05 from "../../assets/dashboard/livros-05.jpg";
import livros06 from "../../assets/dashboard/livros-06.jpg";
import livros07 from "../../assets/dashboard/livros-07.jpg";
import biblioteca01 from "../../assets/dashboard/biblioteca-01.jpg";
import biblioteca02 from "../../assets/dashboard/biblioteca-02.jpg";
import mesa01 from "../../assets/dashboard/mesa-01.jpg";
import mesa02 from "../../assets/dashboard/mesa-02.jpg";
import mesa03 from "../../assets/dashboard/mesa-03.jpg";
import mesa05 from "../../assets/dashboard/mesa-05.jpg";
import caderno02 from "../../assets/dashboard/caderno-02.jpg";

const imagens = [
  livros01,
  livros02,
  livros03,
  livros04,
  livros05,
  livros06,
  livros07,
  biblioteca01,
  biblioteca02,
  mesa01,
  mesa02,
  mesa03,
  mesa05,
  caderno02,
];

let fila = [];

function embaralhar(lista) {
  const resultado = [...lista];
  for (let indice = resultado.length - 1; indice > 0; indice -= 1) {
    const aleatorio = Math.floor(Math.random() * (indice + 1));
    [resultado[indice], resultado[aleatorio]] = [resultado[aleatorio], resultado[indice]];
  }
  return resultado;
}

export function proximaImagemDashboard() {
  if (fila.length === 0) fila = embaralhar(imagens);
  return fila.pop();
}
