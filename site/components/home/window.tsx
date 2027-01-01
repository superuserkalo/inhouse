import type { ComponentType } from "react";
import type { Business } from "./businesses";
import { Icon, Mark } from "./icons";
import { Bakery } from "./screens/bakery";
import { BikeShop } from "./screens/bike-shop";
import { Cleaning } from "./screens/cleaning";
import { Florist } from "./screens/florist";
import { Moving } from "./screens/moving";
import { SurfSchool } from "./screens/surf-school";

const SCREENS: Record<Business["id"], ComponentType> = {
  "bike-shop": BikeShop,
  bakery: Bakery,
  florist: Florist,
  cleaning: Cleaning,
  "surf-school": SurfSchool,
  moving: Moving,
};

/** A picture of the product, drawn at 980 pixels wide and scaled to fit. */
export function AppWindow({ business, state }: { business: Business; state: "still" | "in" | "out" }) {
  const { id, app, initials, screens, chat } = business;
  const Screen = SCREENS[id];
  return (
    <div className={`w w-${state}`} data-biz={id}>
      <section className="w-chat">
        <header>
          <Mark />
          Inhouse
        </header>
        <div className="w-log">
          {chat.map(([who, text], i) => (
            <p key={text} className={`m ${who}`} style={{ "--i": i }}>
              {text}
            </p>
          ))}
          <div className="m w-card" style={{ "--i": chat.length }}>
            <i className="w-tile">{initials}</i>
            <span>
              <b>{app}</b>
              <small>
                {screens
                  .slice(0, 3)
                  .map(([name]) => name)
                  .join(", ")}
              </small>
            </span>
          </div>
        </div>
        <div className="w-box">
          Ask for a change
          <i>
            <Icon name="send" />
          </i>
        </div>
      </section>
      <section className="w-app">
        <div className="w-nav">
          <header>
            <i className="w-tile">{initials}</i>
            {app}
          </header>
          <div>
            {screens.map(([name, icon], i) => (
              <span key={name} className={i ? "n" : "n on"} style={{ "--i": i }}>
                <Icon name={icon} />
                {name}
              </span>
            ))}
          </div>
        </div>
        <div className={`w-main ${id}`}>
          <Screen />
        </div>
      </section>
    </div>
  );
}
